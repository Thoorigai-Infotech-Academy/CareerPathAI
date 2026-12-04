
import os

from fastapi import APIRouter, Depends, HTTPException
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models import User
from schemas import GoogleAuthRequest, UserCreate, UserResponse


router = APIRouter(
    prefix="/api/users",
    tags=["Users"]
)


@router.post("/register", response_model=UserResponse)
def register_user(
    user_data: UserCreate,
    db: Session = Depends(get_db)
):

    # Check whether email already exists
    existing_user = db.query(User).filter(
        User.email == user_data.email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )

    # Create new user
    new_user = User(
        full_name=user_data.full_name,
        email=user_data.email,
        location=user_data.location
    )

    # Save user into database
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return new_user


@router.post("/google", response_model=UserResponse)
def google_sign_in(
    auth_data: GoogleAuthRequest,
    db: Session = Depends(get_db)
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

    return user
