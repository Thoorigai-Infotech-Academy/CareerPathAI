
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pathlib import Path

from database import get_db
from models import Resume
from career_ai import ResumeAIEngine

router = APIRouter(
    prefix="/api/ai-resume",
    tags=["AI Resume Analysis"]
)


@router.post("/{resume_id}/analyze")
def analyze_resume_with_ai(
    resume_id: int,
    target_role: str = None,
    db: Session = Depends(get_db)
):

    # Find resume in database
    resume = db.query(Resume).filter(
        Resume.id == resume_id
    ).first()

    if not resume:
        raise HTTPException(
            status_code=404,
            detail="Resume not found"
        )

    # Check uploaded file
    file_path = Path(resume.file_path)

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Resume file not found"
        )

    try:
        # Initialize Gemini AI
        engine = ResumeAIEngine()

        # Run Member 3's AI pipeline
        result = engine.run_pipeline(
            file_path=file_path,
            target_role=target_role
        )

        # Convert Pydantic results into JSON
        ai_result = {
            "char_count": result["resume_section"]["char_count"],
            "extracted_links": result["resume_section"]["extracted_links"],
            "structured_resume": result["resume_section"]["structured_resume"].model_dump(),
            "main_section": {
                "target_role": result["main_section"]["target_role"],
                "candidate_name": result["main_section"]["candidate_name"],
                "missed_in_resume": result["main_section"]["missed_in_resume"],
                "fix_my_resume": result["main_section"]["fix_my_resume"].model_dump(),
                "important_features": result["main_section"]["important_features"]
            }
        }

                # Save AI results
        resume.parsed_data = {
            **(resume.parsed_data or {}),
            "ai_analysis": ai_result
        }

        resume.status = "ai_analyzed"

        db.commit()
        db.refresh(resume)

        return {
            "message": "AI resume analysis completed successfully",
            "resume_id": resume.id,
            "status": resume.status,
            "ai_analysis": ai_result
        }

    except Exception as error:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail=f"AI resume analysis failed: {str(error)}"
        )


@router.get("/{resume_id}/analysis")
def get_ai_resume_analysis(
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

    if not resume.parsed_data or "ai_analysis" not in resume.parsed_data:
        raise HTTPException(
            status_code=404,
            detail="AI analysis not found. Analyze the resume first."
        )

    return {
        "resume_id": resume.id,
        "filename": resume.original_filename,
        "status": resume.status,
        "ai_analysis": resume.parsed_data["ai_analysis"]
    }
