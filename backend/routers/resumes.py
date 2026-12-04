from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException
from sqlalchemy.orm import Session
from pathlib import Path
from uuid import uuid4

from database import get_db
from models import Resume, User, Skill
from resume_parser import analyze_resume


router = APIRouter(
    prefix="/api/resumes",
    tags=["Resumes"]
)

# Store files inside backend/uploads
UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Maximum file size: 10 MB
MAX_FILE_SIZE = 10 * 1024 * 1024

# Allowed formats
ALLOWED_EXTENSIONS = {".pdf", ".docx"}


@router.post("/upload")
def upload_resume(
    user_id: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):

    # Check file extension
    extension = Path(file.filename or "").suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are allowed"
        )

    # Check whether user exists
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found. Register first."
        )

    # Generate a unique filename
    stored_filename = f"{uuid4().hex}{extension}"
    file_path = UPLOAD_DIR / stored_filename

    total_size = 0
    first_chunk = True

    try:
        with file_path.open("wb") as output:

            while True:
                chunk = file.file.read(1024 * 1024)

                if not chunk:
                    break

                if first_chunk:
                    # Basic file signature check
                    if extension == ".pdf" and not chunk.startswith(b"%PDF-"):
                        raise HTTPException(
                            status_code=400,
                            detail="Invalid PDF file"
                        )

                    if extension == ".docx" and not chunk.startswith(b"PK"):
                        raise HTTPException(
                            status_code=400,
                            detail="Invalid DOCX file"
                        )

                    first_chunk = False

                total_size += len(chunk)

                if total_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="File size must not exceed 10 MB"
                    )

                output.write(chunk)

        if total_size == 0:
            raise HTTPException(
                status_code=400,
                detail="Uploaded file is empty"
            )

        # Save resume information in SQLite
        new_resume = Resume(
            user_id=user_id,
            original_filename=file.filename,
            stored_filename=stored_filename,
            file_path=str(file_path),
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

    except Exception:
        db.rollback()

        if file_path.exists():
            file_path.unlink()

        raise

    finally:
        file.file.close()

@router.get("/user/{user_id}")
def get_user_resumes(
    user_id: int,
    db: Session = Depends(get_db)
):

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
    db: Session = Depends(get_db)
):

    # Find the resume in the database
    resume = db.query(Resume).filter(
        Resume.id == resume_id
    ).first()

    if not resume:
        raise HTTPException(
            status_code=404,
            detail="Resume not found"
        )

    # Check whether the uploaded file exists
    file_path = Path(resume.file_path)

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Resume file not found"
        )

    try:
        # Analyse the resume
        analysis = analyze_resume(str(file_path))

        # Save extracted information in SQLite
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

    except Exception as error:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail=f"Resume analysis failed: {str(error)}"
        )


@router.get("/{resume_id}/analysis")
def get_resume_analysis(
    resume_id: int,
    db: Session = Depends(get_db)
):

    resume = db.query(Resume).filter(
        Resume.id == resume_id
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
    db: Session = Depends(get_db)
):

    resume = db.query(Resume).filter(
        Resume.id == resume_id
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
