
import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from job_normalizer import clean_job_description, normalize_job_record
from job_parser import append_experience_requirement
from models import User, Job, Application, Skill
from schemas import (
    ApplicationCreate,
    ApplicationStatusUpdate,
    ApplicationResponse
)
from security import get_current_user, require_owner

router = APIRouter(
    prefix="/api/applications",
    tags=["Application Tracking"]
)


class LiveJobApplicationCreate(BaseModel):
    status: Literal["saved", "applied"]
    job_id: int | str | None = None
    title: str = Field(min_length=2, max_length=150)
    company: str = Field(min_length=2, max_length=150)
    location: str | None = Field(default=None, max_length=150)
    job_type: str | None = Field(default=None, max_length=50)
    experience_requirement: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=20000)
    skills: list[str] = Field(default_factory=list, max_length=50)
    apply_url: str | None = Field(default=None, max_length=500)
    source: str | None = Field(default=None, max_length=100)
    external_id: str | None = Field(default=None, max_length=255)
    ats_score: int | None = Field(default=None, ge=0, le=100)

    model_config = ConfigDict(str_strip_whitespace=True)


def _live_application_notes(
    existing_notes: str | None,
    metadata: dict,
) -> str:
    try:
        parsed_notes = json.loads(existing_notes) if existing_notes else None
    except json.JSONDecodeError:
        parsed_notes = None

    if isinstance(parsed_notes, dict) and "_careerpath_live_job" in parsed_notes:
        notes = parsed_notes
    elif existing_notes:
        notes = {"user_notes": existing_notes}
    else:
        notes = {}

    notes["_careerpath_live_job"] = metadata
    return json.dumps(notes, separators=(",", ":"), ensure_ascii=True)


# Save a job
@router.post(
    "/live",
    response_model=ApplicationResponse,
)
def save_live_job_application(
    application_data: LiveJobApplicationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    normalized = normalize_job_record({
        "title": application_data.title,
        "company": application_data.company,
        "location": application_data.location,
        "job_type": application_data.job_type,
        "experience_requirement": application_data.experience_requirement,
        "description": clean_job_description(application_data.description),
        "skills": application_data.skills,
        "source_url": application_data.apply_url,
    })

    job = None
    if isinstance(application_data.job_id, int) and not isinstance(
        application_data.job_id, bool
    ):
        job = db.query(Job).filter(Job.id == application_data.job_id).first()

    if job is None:
        job = db.query(Job).filter(
            func.lower(Job.title) == normalized["title"].casefold(),
            func.lower(Job.company) == normalized["company"].casefold(),
        ).first()

    if job is None:
        job = Job(
            title=normalized["title"],
            company=normalized["company"],
            location=normalized["location"],
            job_type=normalized["job_type"],
            description=append_experience_requirement(
                normalized["description"],
                normalized["experience"],
            ),
            source_url=normalized["source_url"],
        )
        for skill_name in normalized["skills"]:
            skill = db.query(Skill).filter(
                func.lower(Skill.name) == skill_name.casefold()
            ).first()
            if skill is None:
                skill = Skill(name=skill_name)
            job.required_skills.append(skill)
        db.add(job)
        db.flush()
    else:
        if not job.location:
            job.location = normalized["location"]
        if not job.job_type:
            job.job_type = normalized["job_type"]
        if not job.description:
            job.description = append_experience_requirement(
                normalized["description"],
                normalized["experience"],
            )
        if not job.source_url and normalized["source_url"]:
            job.source_url = normalized["source_url"]

    application = db.query(Application).filter(
        Application.user_id == current_user.id,
        Application.job_id == job.id,
    ).first()
    metadata = {
        "ats_score": application_data.ats_score,
        "source": application_data.source,
        "external_id": application_data.external_id,
    }
    if application is None:
        application = Application(
            user_id=current_user.id,
            job_id=job.id,
            status=application_data.status,
            applied_at=(
                datetime.now(timezone.utc)
                if application_data.status == "applied" else None
            ),
        )
        db.add(application)
    else:
        application.status = application_data.status
        application.applied_at = (
            datetime.now(timezone.utc)
            if application_data.status == "applied" else None
        )

    application.notes = _live_application_notes(application.notes, metadata)
    db.commit()
    db.refresh(application)
    return application


@router.post(
    "/{user_id}/{job_id}",
    response_model=ApplicationResponse
)
def save_application(
    user_id: int,
    job_id: int,
    application_data: ApplicationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_owner(user_id, current_user)

    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    job = db.query(Job).filter(
        Job.id == job_id
    ).first()

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
        )

    existing = db.query(Application).filter(
        Application.user_id == user_id,
        Application.job_id == job_id
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Job already saved"
        )

    new_application = Application(
        user_id=user_id,
        job_id=job_id,
        status="saved",
        notes=application_data.notes
    )

    db.add(new_application)
    db.commit()
    db.refresh(new_application)

    return new_application


# View all applications of a user
@router.get(
    "/user/{user_id}",
    response_model=list[ApplicationResponse]
)
def get_user_applications(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_owner(user_id, current_user)

    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    applications = db.query(Application).filter(
        Application.user_id == user_id
    ).order_by(Application.id.desc()).all()

    return applications


# Update application status
@router.patch(
    "/{application_id}/status",
    response_model=ApplicationResponse
)
def update_application_status(
    application_id: int,
    status_data: ApplicationStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    application = db.query(Application).filter(
        Application.id == application_id,
        Application.user_id == current_user.id,
    ).first()

    if not application:
        raise HTTPException(
            status_code=404,
            detail="Application not found"
        )

    application.status = status_data.status

    db.commit()
    db.refresh(application)

    return application
