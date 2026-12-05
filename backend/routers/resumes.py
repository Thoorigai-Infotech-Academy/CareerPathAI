import io
import mimetypes
import os
import tempfile
import zipfile
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from pathlib import Path
from uuid import uuid4

from database import get_db
from models import Resume, User, Skill
from resume_parser import analyze_resume
from security import get_current_user, require_owner
from storage import (
    create_signed_upload_token,
    download_object,
    remove_object,
    upload_object,
)


router = APIRouter(
    prefix="/api/resumes",
    tags=["Resumes"]
)

# Maximum file size: 10 MB
MAX_FILE_SIZE = 10 * 1024 * 1024

# Allowed formats
ALLOWED_EXTENSIONS = {".pdf", ".docx"}


class ResumeUploadIntent(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    size: int = Field(gt=0, le=MAX_FILE_SIZE)


class ResumeUploadCompletion(ResumeUploadIntent):
    path: str = Field(min_length=1, max_length=500)


def _validate_file_content(extension: str, content: bytes) -> None:
    if extension == ".pdf" and not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file")
    if extension != ".docx":
        return

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            names = archive.namelist()
            if "[Content_Types].xml" not in names or "word/document.xml" not in names:
                raise HTTPException(status_code=400, detail="Invalid DOCX file")
            if archive.testzip() is not None:
                raise HTTPException(status_code=400, detail="Invalid DOCX file")
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="Invalid DOCX file") from None


@router.post("/upload-url")
def create_resume_upload_url(
    upload: ResumeUploadIntent,
    current_user: User = Depends(get_current_user),
):
    extension = Path(upload.filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are allowed")

    object_key = f"users/{current_user.id}/{uuid4().hex}{extension}"
    try:
        token = create_signed_upload_token(object_key)
    except Exception:
        raise HTTPException(status_code=503, detail="Unable to prepare resume upload.") from None

    return {
        "path": object_key,
        "token": token,
        "bucket": os.getenv("SUPABASE_STORAGE_BUCKET", "resume-files"),
    }


@router.post("/complete-upload")
def complete_resume_upload(
    upload: ResumeUploadCompletion,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not upload.path.startswith(f"users/{current_user.id}/"):
        raise HTTPException(status_code=404, detail="Resource not found")

    extension = Path(upload.filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are allowed")

    try:
        content = download_object(upload.path)
        if not content or len(content) > MAX_FILE_SIZE or len(content) != upload.size:
            raise HTTPException(status_code=400, detail="Uploaded file size is invalid")
        _validate_file_content(extension, content)

        stored_filename = Path(upload.path).name
        resume = Resume(
            user_id=current_user.id,
            original_filename=upload.filename,
            stored_filename=stored_filename,
            file_path=upload.path,
            status="uploaded",
        )
        db.add(resume)
        db.commit()
        db.refresh(resume)
        return {
            "message": "Resume uploaded successfully",
            "resume_id": resume.id,
            "user_id": resume.user_id,
            "filename": resume.original_filename,
            "status": resume.status,
        }
    except Exception as error:
        db.rollback()
        try:
            remove_object(upload.path)
        except Exception:
            pass
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=503, detail="Unable to store resume. Please try again.") from None


@router.post("/upload")
def upload_resume(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    if os.getenv("VERCEL") == "1" or os.getenv("ENVIRONMENT") == "production":
        raise HTTPException(
            status_code=400,
            detail="Use the signed upload flow configured for production.",
        )

    # Check file extension
    extension = Path(file.filename or "").suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are allowed"
        )

    stored_filename = f"{uuid4().hex}{extension}"
    total_size = 0
    first_chunk = True
    content = bytearray()
    uploaded = False

    try:
        while True:
            chunk = file.file.read(1024 * 1024)
            if not chunk:
                break

            if first_chunk:
                if extension == ".pdf" and not chunk.startswith(b"%PDF-"):
                    raise HTTPException(status_code=400, detail="Invalid PDF file")
                if extension == ".docx" and not chunk.startswith(b"PK"):
                    raise HTTPException(status_code=400, detail="Invalid DOCX file")
                first_chunk = False

            total_size += len(chunk)
            if total_size > MAX_FILE_SIZE:
                raise HTTPException(status_code=413, detail="File size must not exceed 10 MB")
            content.extend(chunk)

        if total_size == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")

        _validate_file_content(extension, bytes(content))

        upload_object(
            stored_filename,
            bytes(content),
            mimetypes.guess_type(file.filename or "")[0] or "application/octet-stream",
        )
        uploaded = True

        new_resume = Resume(
            user_id=current_user.id,
            original_filename=file.filename,
            stored_filename=stored_filename,
            file_path=stored_filename,
            status="uploaded"
        )

        db.add(new_resume)
        db.commit()
        db.refresh(new_resume)

        return {
            "message": "Resume uploaded successfully",
            "resume_id": new_resume.id,
            "user_id": new_resume.user_id,
            "filename": new_resume.original_filename,
            "status": new_resume.status
        }

    except Exception as error:
        db.rollback()
        if uploaded:
            try:
                remove_object(stored_filename)
            except Exception:
                pass
        if isinstance(error, HTTPException):
            raise
        raise HTTPException(status_code=503, detail="Unable to store resume. Please try again.") from None

    finally:
        file.file.close()

@router.get("/user/{user_id}")
def get_user_resumes(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_owner(user_id, current_user)

    # Check whether user exists
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    # Get all resumes belonging to this user
    resumes = db.query(Resume).filter(
        Resume.user_id == user_id
    ).all()

    return {
        "user_id": user_id,
        "total_resumes": len(resumes),
        "resumes": [
            {
                "resume_id": resume.id,
                "filename": resume.original_filename,
                "status": resume.status,
                "uploaded_at": resume.uploaded_at
            }
            for resume in resumes
        ]
    }

@router.get("/{resume_id}/analyze")
def analyze_uploaded_resume(
    resume_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    # Find the resume in the database
    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.user_id == current_user.id,
    ).first()

    if not resume:
        raise HTTPException(
            status_code=404,
            detail="Resume not found"
        )

    try:
        with tempfile.TemporaryDirectory() as working_dir:
            file_path = Path(working_dir) / (resume.stored_filename or "resume.pdf")
            file_path.write_bytes(download_object(resume.file_path or resume.stored_filename))
            analysis = analyze_resume(str(file_path))

        # Save extracted information in the configured database.
        resume.parsed_data = analysis
        resume.status = "analyzed"

        db.commit()
        db.refresh(resume)

        return {
            "message": "Resume analysed successfully",
            "resume_id": resume.id,
            "status": resume.status,
            "analysis": analysis
        }

    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Resume analysis failed.") from None


@router.get("/{resume_id}/analysis")
def get_resume_analysis(
    resume_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.user_id == current_user.id,
    ).first()

    if not resume:
        raise HTTPException(
            status_code=404,
            detail="Resume not found"
        )

    if not resume.parsed_data:
        raise HTTPException(
            status_code=404,
            detail="Resume has not been analysed yet"
        )

    return {
        "resume_id": resume.id,
        "filename": resume.original_filename,
        "status": resume.status,
        "analysis": resume.parsed_data
    }

@router.post("/{resume_id}/save-skills")
def save_resume_skills(
    resume_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.user_id == current_user.id,
    ).first()

    if not resume:
        raise HTTPException(
            status_code=404,
            detail="Resume not found"
        )

    if not resume.parsed_data:
        raise HTTPException(
            status_code=400,
            detail="Analyse the resume first"
        )

    user = db.query(User).filter(
        User.id == resume.user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    extracted_skills = resume.parsed_data.get("skills", [])

    added_skills = []
    existing_skills = []

    for skill_name in extracted_skills:

        skill = db.query(Skill).filter(
            Skill.name.ilike(skill_name)
        ).first()

        if not skill:
            skill = Skill(name=skill_name)
            db.add(skill)
            db.flush()

        if any(s.name.lower() == skill_name.lower() for s in user.skills):
            existing_skills.append(skill_name)
        else:
            user.skills.append(skill)
            added_skills.append(skill_name)

    db.commit()

    return {
        "message": "Resume skills saved successfully",
        "user_id": user.id,
        "added_skills": added_skills,
        "already_existing": existing_skills
    }
