
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import User, Skill
from schemas import UserSkillCreate, SkillResponse
from security import get_current_user, require_owner

router = APIRouter(
    prefix="/api/users",
    tags=["User Skills"]
)


# API 1: Add skill to a user
@router.post("/{user_id}/skills")
def add_user_skill(
    user_id: int,
    skill_data: UserSkillCreate,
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

    skill_name = skill_data.skill_name.strip()

    if not skill_name:
        raise HTTPException(
            status_code=400,
            detail="Skill name cannot be empty"
        )

    skill = db.query(Skill).filter(
        Skill.name.ilike(skill_name)
    ).first()

    if not skill:
        skill = Skill(name=skill_name)
        db.add(skill)
        db.flush()

    if skill not in user.skills:
        user.skills.append(skill)

    db.commit()

    return {
        "message": "Skill added successfully",
        "user_id": user.id,
        "skill": skill.name
    }


# API 2: Get all skills of a user
@router.get("/{user_id}/skills",
            response_model=list[SkillResponse])
def get_user_skills(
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

    return user.skills
