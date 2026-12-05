
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import User, Job, Application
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


# Save a job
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
