
from fastapi import APIRouter, HTTPException
import requests

from services.github_analyzer import analyze_github

router = APIRouter(
    prefix="/api/github",
    tags=["GitHub Analyzer"]
)


@router.get("/{username}")
def get_github_analysis(username: str):

    try:
        result = analyze_github(username)
        return {
            "message": "GitHub profile analyzed successfully",
            "github_analysis": result
        }

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error)
        )

    except requests.RequestException:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to GitHub. Please try again."
        )
