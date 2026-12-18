from job_parser import normalize_skill_list
from learning_recommender import recommend_learning
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import User, Job
from security import get_current_user, require_owner

router = APIRouter(
    prefix="/api/learning",
    tags=["Learning Recommendations"]
)


# Learning topics for different skills
learning_data = {
    "fastapi": {
        "level": "Beginner",
        "topic": "FastAPI Fundamentals",
        "next_step": "Learn API routes, HTTP methods and request handling."
    },
    "react": {
        "level": "Beginner",
        "topic": "React Fundamentals",
        "next_step": "Learn components, props, state and hooks."
    },
    "python": {
        "level": "Beginner",
        "topic": "Python Programming",
        "next_step": "Learn variables, functions, loops and OOP."
    },
    "sql": {
        "level": "Beginner",
        "topic": "SQL Fundamentals",
        "next_step": "Learn SELECT, JOIN, INSERT and database queries."
    },
    "java": {
        "level": "Beginner",
        "topic": "Java Programming",
        "next_step": "Learn classes, objects and exception handling."
    },
    "git": {
        "level": "Beginner",
        "topic": "Git and GitHub",
        "next_step": "Learn commits, branches and version control."
    }
}


@router.get("/{user_id}/{job_id}")
def get_learning_recommendations(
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

    # Get user skills
    user_skills = set(
    normalize_skill_list([skill.name for skill in user.skills])
)

    # Get required job skills
    required_skills = set(
    normalize_skill_list([skill.name for skill in job.required_skills])
)


    # Identify missing skills
    missing_skills = required_skills - user_skills
    learning_resources = recommend_learning(
    sorted(missing_skills)
)

    # Generate recommendations
    recommendations = []

    for skill in sorted(missing_skills):

        recommendation = learning_data.get(
            skill,
            {
                "level": "Beginner",
                "topic": f"{skill.title()} Fundamentals",
                "next_step": f"Start learning the basics of {skill}."
            }
        )

        recommendations.append({
    "skill": skill,
    "level": recommendation["level"],
    "topic": recommendation["topic"],
    "next_step": recommendation["next_step"],
    "resources": next(
        (
            item["resources"]
            for item in learning_resources
            if item["skill"] == skill
        ),
        []
    )
})
    return {
        "user_id": user.id,
        "job_id": job.id,
        "job_title": job.title,
        "missing_skills": sorted(missing_skills),
        "total_recommendations": len(recommendations),
        "recommendations": recommendations
    }
