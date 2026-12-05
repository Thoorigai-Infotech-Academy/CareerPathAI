from job_parser import normalize_skill_list
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import User, Job
from security import get_current_user, require_owner

router = APIRouter(
    prefix="/api/skill-gap",
    tags=["Skill Gap Analysis"]
)


@router.get("/{user_id}/{job_id}")
def analyze_skill_gap(
    user_id: int,
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_owner(user_id, current_user)

    # Find user
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    # Find job
    job = db.query(Job).filter(
        Job.id == job_id
    ).first()

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
        )

    # Get user's current skills
    user_skills = set(
    normalize_skill_list([skill.name for skill in user.skills])
)

    # Get job's required skills
    required_skills = set(
    normalize_skill_list([skill.name for skill in job.required_skills])
)

    # Find skills already known
    matching_skills = user_skills.intersection(
        required_skills
    )

    # Find missing skills
    missing_skills = required_skills - user_skills

    # Calculate skill gap
    skill_gap_count = len(missing_skills)

    # Calculate completion percentage
    if required_skills:
        completion_percentage = round(
            len(matching_skills) / len(required_skills) * 100,
            2
        )
    else:
        completion_percentage = 0

    return {
        "user_id": user.id,
        "job_id": job.id,
        "job_title": job.title,
        "current_skills": sorted(user_skills),
        "matching_skills": sorted(matching_skills),
        "missing_skills": sorted(missing_skills),
        "skill_gap_count": skill_gap_count,
        "completion_percentage": completion_percentage
    }
