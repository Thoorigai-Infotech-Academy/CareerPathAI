
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import Resume, Job, User
from security import get_current_user

router = APIRouter(
    prefix="/api/resume-analysis",
    tags=["Resume Analysis"]
)


@router.get("/{resume_id}/{job_id}")
def compare_resume_with_job(
    resume_id: int,
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.user_id == current_user.id,
    ).first()

    if not resume:
        raise HTTPException(404, "Resume not found")

    if not resume.parsed_data:
        raise HTTPException(400, "Analyse the resume first")

    job = db.query(Job).filter(
        Job.id == job_id
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    resume_skills = {
        skill.lower()
        for skill in resume.parsed_data.get("skills", [])
    }

    required_skills = {
        skill.name.lower()
        for skill in job.required_skills
    }

    matching_skills = sorted(resume_skills & required_skills)
    missing_skills = sorted(required_skills - resume_skills)

    total = len(required_skills)

    percentage = (
        round(len(matching_skills) / total * 100, 2)
        if total else 0
    )

    return {
        "resume_id": resume.id,
        "job_id": job.id,
        "job_title": job.title,
        "matching_skills": matching_skills,
        "missing_skills": missing_skills,
        "match_percentage": percentage,
        "total_required_skills": total
    }
