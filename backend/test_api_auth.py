import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from models import User
from routers.resumes import router as resumes_router
from routers.user_skills import router as user_skills_router
from routers.users import router as users_router
from security import create_access_token


@pytest.fixture
def client_and_users(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "integration-test-signing-key-with-32-bytes")
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine)
    db = session_factory()
    first_user = User(full_name="First User", email="first@example.com")
    second_user = User(full_name="Second User", email="second@example.com")
    db.add_all([first_user, second_user])
    db.commit()
    db.refresh(first_user)
    db.refresh(second_user)

    app = FastAPI()
    app.include_router(user_skills_router)
    app.include_router(resumes_router)
    app.include_router(users_router)

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    yield client, first_user, second_user
    client.close()
    db.close()
    engine.dispose()


def test_private_route_requires_authentication(client_and_users):
    client, first_user, _second_user = client_and_users

    response = client.get(f"/api/users/{first_user.id}/skills")

    assert response.status_code == 401


def test_current_user_route_requires_authentication(client_and_users):
    client, _first_user, _second_user = client_and_users

    response = client.get("/api/users/me")

    assert response.status_code == 401


def test_current_user_route_returns_the_authenticated_profile(client_and_users):
    client, first_user, _second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))

    response = client.get("/api/users/me")

    assert response.status_code == 200
    assert response.json()["user"]["id"] == first_user.id
    assert response.json()["user"]["email"] == first_user.email


def test_private_route_hides_another_users_records(client_and_users):
    client, first_user, second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))

    response = client.get(f"/api/users/{second_user.id}/skills")

    assert response.status_code == 404


def test_private_route_allows_the_authenticated_owner(client_and_users):
    client, first_user, _second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))

    response = client.get(f"/api/users/{first_user.id}/skills")

    assert response.status_code == 200
    assert response.json() == []


def test_signed_upload_intent_is_authenticated_and_user_scoped(client_and_users, monkeypatch):
    client, first_user, _second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))
    monkeypatch.setattr(
        "routers.resumes.create_signed_upload_token",
        lambda object_key: f"signed:{object_key}",
    )

    response = client.post(
        "/api/resumes/upload-url",
        json={"filename": "resume.pdf", "size": 32},
    )

    assert response.status_code == 200
    assert response.json()["path"].startswith(f"users/{first_user.id}/")
    assert response.json()["token"].startswith("signed:")
    assert response.json()["bucket"] == "resumes"


def test_signed_upload_completion_validates_and_records_resume(client_and_users, monkeypatch):
    client, first_user, _second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))
    content = b"%PDF-test"
    object_key = f"users/{first_user.id}/resume.pdf"
    monkeypatch.setattr("routers.resumes.download_object", lambda _key: content)
    monkeypatch.setattr("routers.resumes.remove_object", lambda _key: None)

    response = client.post(
        "/api/resumes/complete-upload",
        json={"path": object_key, "filename": "resume.pdf", "size": len(content)},
    )

    assert response.status_code == 200
    assert response.json()["filename"] == "resume.pdf"


def test_signed_upload_completion_rejects_another_users_path(client_and_users):
    client, first_user, second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))

    response = client.post(
        "/api/resumes/complete-upload",
        json={
            "path": f"users/{second_user.id}/resume.pdf",
            "filename": "resume.pdf",
            "size": 9,
        },
    )

    assert response.status_code == 404


def test_google_login_sets_http_only_session_cookie(client_and_users, monkeypatch):
    client, first_user, _second_user = client_and_users
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client")
    monkeypatch.setattr(
        "routers.users.id_token.verify_oauth2_token",
        lambda *_args, **_kwargs: {
            "email": first_user.email,
            "email_verified": True,
            "name": first_user.full_name,
        },
    )

    response = client.post("/api/users/google", json={"id_token": "google-test-token"})

    assert response.status_code == 200
    assert response.json()["user"]["id"] == first_user.id
    assert "careerpath_session=" in response.headers["set-cookie"]
    assert "httponly" in response.headers["set-cookie"].lower()


def test_logout_clears_session_cookie(client_and_users):
    client, first_user, _second_user = client_and_users
    client.cookies.set("careerpath_session", create_access_token(first_user.id))

    response = client.post("/api/users/logout")

    assert response.status_code == 200
    assert "max-age=0" in response.headers["set-cookie"].lower()
