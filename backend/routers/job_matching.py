from job_parser import normalize_skill_list
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import User, Job
from security import get_current_user, require_owner

router = APIRouter(
    prefix="/api/matching",
    tags=["Job Matching"]
)


@router.get("/{user_id}/{job_id}")
def match_user_with_job(
    user_id: int,
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_owner(user_id, current_user)

    # Find user
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    # Find job
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
        )

    # Get user skills
    user_skills = set(
      normalize_skill_list([skill.name for skill in user.skills])
)

    required_skills = set(
      normalize_skill_list([skill.name for skill in job.required_skills])
)

    # Find matching skills
    matching_skills = user_skills.intersection(
        required_skills
    )

    # Find missing skills
    missing_skills = required_skills - user_skills

    # Calculate percentage
    if required_skills:
        match_percentage = round(
            len(matching_skills) / len(required_skills) * 100,
            2
        )
    else:
        match_percentage = 0

    return {
        "user_id": user.id,
        "job_id": job.id,
        "job_title": job.title,
        "match_percentage": match_percentage,
        "matching_skills": sorted(matching_skills),
        "missing_skills": sorted(missing_skills)
    }