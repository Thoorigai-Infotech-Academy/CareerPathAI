
import os

from fastapi import APIRouter, Depends, HTTPException, Response
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models import User
from schemas import GoogleAuthRequest, UserResponse
from security import create_access_token, get_current_user

IS_PRODUCTION = os.getenv("VERCEL") == "1" or os.getenv("ENVIRONMENT") == "production"


router = APIRouter(
    prefix="/api/users",
    tags=["Users"]
)


@router.post("/google")
def google_sign_in(
    auth_data: GoogleAuthRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail="Google authentication is not configured"
        )

    try:
        claims = id_token.verify_oauth2_token(
            auth_data.id_token,
            GoogleRequest(),
            audience=client_id
        )
    except (ValueError, GoogleAuthError):
        raise HTTPException(
            status_code=401,
            detail="Invalid Google ID token"
        ) from None

    email = claims.get("email")
    if not email or claims.get("email_verified") is not True:
        raise HTTPException(
            status_code=401,
            detail="Google account email is not verified"
        )

    user = db.query(User).filter(
        func.lower(User.email) == email.lower()
    ).first()

    if not user:
        full_name = (claims.get("name") or email.split("@", 1)[0]).strip()
        user = User(
            full_name=(full_name or email)[:100],
            email=email.lower()
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    response.set_cookie(
        key="careerpath_session",
        value=create_access_token(user.id),
        max_age=8 * 60 * 60,
        httponly=True,
        secure=IS_PRODUCTION,
        samesite="none" if IS_PRODUCTION else "lax",
        path="/",
    )
    return {"user": UserResponse.model_validate(user).model_dump()}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key="careerpath_session",
        httponly=True,
        secure=IS_PRODUCTION,
        samesite="none" if IS_PRODUCTION else "lax",
        path="/",
    )
    return {"message": "Signed out"}


@router.get("/me")
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
):
    return {"user": UserResponse.model_validate(current_user).model_dump()}
