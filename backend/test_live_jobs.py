import json
import logging
import re
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from job_normalizer import normalize_job_record
from models import Application, Job, RapidApiJobIdentity, Resume, Skill, User
from routers.applications import router as applications_router
from routers.job_matching import router as job_matching_router
from routers.jobs import router as jobs_router
from routers import jobs as jobs_router_module
from security import create_access_token


def _create_live_jobs_client(monkeypatch, existing_jobs=()):
    monkeypatch.setenv("AUTH_SECRET_KEY", "integration-test-signing-key-with-32-bytes")
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    db = sessionmaker(bind=engine)()
    user = User(full_name="Live Jobs User", email="live-jobs@example.com")
    db.add(user)
    db.add_all(existing_jobs)
    db.commit()
    db.refresh(user)

    app = FastAPI()
    app.include_router(jobs_router)
    app.include_router(applications_router)
    app.include_router(job_matching_router)

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    client.cookies.set("careerpath_session", create_access_token(user.id))
    return client, db, engine


def test_normalize_rapidapi_job_fields_and_preserves_full_description():
    description = f"Python API engineering responsibilities. {'Details. ' * 700}"
    normalized = normalize_job_record({
        "job_title": "Backend Engineer",
        "employer_name": "Rapid Company",
        "job_is_remote": True,
        "job_employment_type": "Full-time",
        "job_description": description,
        "job_apply_link": "https://example.com/apply",
        "job_required_skills": ["Python", "FastAPI"],
        "job_required_experience": {"required_experience_in_months": 24},
    })

    assert normalized["title"] == "Backend Engineer"
    assert normalized["company"] == "Rapid Company"
    assert normalized["location"] == "Remote"
    assert normalized["job_type"] == "Full-time"
    assert normalized["experience"] == "2+ years"
    assert normalized["description"] == description.strip()
    assert normalized["source_url"] == "https://example.com/apply"
    assert normalized["skills"] == ["Python", "FastAPI"]
    assert normalized["posted_at"] is None


def test_normalize_public_job_board_fields_and_experience_from_description():
    posted_at = datetime(2026, 12, 14, 8, 30, tzinfo=timezone.utc)
    expires_at = datetime(2026, 12, 31, 8, 30, tzinfo=timezone.utc)
    normalized = normalize_job_record({
        "title": "Python Engineer",
        "company_name": "Public Board Company",
        "candidate_required_location": "Remote",
        "job_types": ["part_time"],
        "description": "Build Python services with at least 4 years of experience.",
        "url": "https://example.com/public-board-job",
        "tags": ["Python", "Docker"],
        "publication_date": posted_at.isoformat(),
        "valid_through": expires_at.isoformat(),
    })

    assert normalized["company"] == "Public Board Company"
    assert normalized["location"] == "Remote"
    assert normalized["job_type"] == "Part-time"
    assert normalized["experience"] == "4+ years"
    assert normalized["source_url"] == "https://example.com/public-board-job"
    assert normalized["skills"] == ["Python", "Docker"]
    assert normalized["posted_at"] == "2026-12-14T08:30:00Z"
    assert normalized["expires_at"] == "2026-12-31T08:30:00Z"


def test_normalize_epoch_millisecond_posted_and_expiration_timestamps():
    posted_at = datetime(2026, 12, 14, 8, 30, tzinfo=timezone.utc)
    expires_at = datetime(2026, 12, 31, 8, 30, tzinfo=timezone.utc)
    normalized = normalize_job_record({
        "title": "Python Engineer",
        "company": "Timestamp Company",
        "job_posted_at_datetime_utc": int(posted_at.timestamp() * 1000),
        "job_offer_expiration_timestamp": int(expires_at.timestamp() * 1000),
    })

    assert normalized["posted_at"] == "2026-12-14T08:30:00Z"
    assert normalized["expires_at"] == "2026-12-31T08:30:00Z"


def test_normalize_provider_posted_epoch_seconds_and_skip_invalid_timestamp():
    posted_at = datetime(2026, 12, 14, 8, 30, tzinfo=timezone.utc)
    rapidapi_job = normalize_job_record({
        "job_posted_at_datetime_utc": "not a timestamp",
        "job_posted_at_timestamp": int(posted_at.timestamp()),
    })
    arbeitnow_job = normalize_job_record({
        "created_at": int(posted_at.timestamp()),
    })
    missing_timestamp_job = normalize_job_record({
        "job_posted_at_datetime_utc": "not a timestamp",
        "job_posted_at_timestamp": None,
    })

    assert rapidapi_job["posted_at"] == "2026-12-14T08:30:00Z"
    assert arbeitnow_job["posted_at"] == "2026-12-14T08:30:00Z"
    assert missing_timestamp_job["posted_at"] is None


def test_live_jobs_fetch_normalizes_and_persists_jobs_for_matching(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    monkeypatch.delenv("RAPIDAPI_HOST", raising=False)
    posted_at = datetime.now(timezone.utc) - timedelta(days=1)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "data": [{
                    "job_id": "rapidapi-python-backend-1",
                    "job_title": "Python Backend Engineer",
                    "employer_name": "Rapid Company",
                    "job_location": "Toronto, Canada",
                    "job_employment_type": "Full-time",
                    "job_description": "Build Python APIs and FastAPI services.",
                    "job_apply_link": "https://example.com/python-role",
                    "job_required_skills": ["Python", "FastAPI"],
                    "job_required_experience": {
                        "required_experience_in_months": 24,
                    },
                    "job_posted_at_datetime_utc": posted_at.isoformat(),
                    "job_offer_expiration_datetime_utc": expires_at.isoformat(),
                }],
            }

    class FakeAsyncClient:
        def __init__(self, timeout):
            assert timeout == 15.0

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, headers, params):
            calls.append((url, headers, params))
            return FakeResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get(
            "/api/jobs/live",
            params={
                "query": "python backend",
                "location": "Toronto",
                "page": 2,
                "limit": 5,
                "num_pages": 2,
            },
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "rapidapi"
        assert payload["page"] == 2
        assert payload["num_pages"] == 2
        assert payload["has_more"] is False
        job = payload["jobs"][0]
        assert job["title"] == "Python Backend Engineer"
        assert job["company"] == "Rapid Company"
        assert job["location"] == "Toronto, Canada"
        assert job["job_type"] == "Full-time"
        assert job["experience_requirement"] == "2+ years"
        assert job["source_url"] == "https://example.com/python-role"
        assert job["is_live"] is True
        assert datetime.fromisoformat(job["posted_at"].replace("Z", "+00:00")) == posted_at
        assert datetime.fromisoformat(job["expires_at"].replace("Z", "+00:00")) == expires_at
        assert "Build Python APIs" in job["description"]
        stored_job = db.query(Job).filter_by(id=job["id"]).one()
        assert {skill.name for skill in stored_job.required_skills} == {"Python", "FastAPI"}
        user = db.query(User).one()
        db.add(Resume(
            user_id=user.id,
            original_filename="resume.pdf",
            parsed_data={
                "skills": ["Python", "FastAPI"],
                "experience_years": 3,
                "experience": [{"role": "Python Backend Engineer", "duration": "3 years"}],
                "projects": [{
                    "name": "Python API",
                    "description": "Build Python APIs",
                    "technologies": ["Python", "FastAPI"],
                }],
            },
        ))
        db.commit()
        match_response = client.get(f"/api/matching/{user.id}")
        assert match_response.status_code == 200
        match = match_response.json()[0]
        assert match["job_id"] == job["id"]
        assert match["match_percentage"] == 100
        assert match["ats_score"] is not None
        assert match["semantic_role_fit_score"] is not None
        assert match["experience_project_relevance_score"] is not None
        assert calls == [(
            "https://jsearch-ninja1.p.rapidapi.com/searchJobs",
            {
                "X-RapidAPI-Key": "rapidapi-test-key",
                "X-RapidAPI-Host": "jsearch-ninja1.p.rapidapi.com",
            },
            {
                "query": "python backend",
                "page": 2,
                "num_pages": 2,
                "limit": 5,
                "location": "Toronto",
            },
        )]
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_excludes_existing_apply_urls_and_normalized_titles(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    existing_jobs = [
        Job(
            title="Old listing title",
            company="Old Company",
            location="Remote",
            source_url="https://example.com/apply?utm_campaign=stored",
        ),
        Job(
            title="Full Stack Engineer",
            company="Rapid Company",
            location="Toronto",
            source_url="https://example.com/older-listing",
        ),
    ]

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [
                {
                    "job_id": "same-apply-url",
                    "job_title": "A changed title",
                    "employer_name": "A changed company",
                    "job_apply_link": "https://example.com/apply?utm_campaign=live#apply",
                },
                {
                    "job_id": "same-title-company",
                    "job_title": "Full-Stack Engineer",
                    "employer_name": "RAPID COMPANY",
                    "job_apply_link": "https://example.com/new-url",
                },
                {
                    "job_id": "fresh-role",
                    "job_title": "Data Platform Engineer",
                    "employer_name": "Fresh Company",
                    "job_apply_link": "https://example.com/fresh-role",
                    "job_description": "Build real-time data platforms.",
                },
            ]}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, *_args, **_kwargs):
            return FakeResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch, existing_jobs)

    try:
        response = client.get("/api/jobs/live", params={"query": "data"})
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "rapidapi"
        assert [job["title"] for job in payload["jobs"]] == ["Data Platform Engineer"]
        assert db.query(Job).count() == 3
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_excludes_external_ids_seen_on_previous_pages(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")

    class FakeResponse:
        def __init__(self, job):
            self.job = job

        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [self.job]}

    class FakeAsyncClient:
        requests = 0

        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            if "jsearch-ninja1" not in url:
                raise httpx.ConnectError("Public provider unavailable")
            self.__class__.requests += 1
            if self.__class__.requests == 1:
                return FakeResponse({
                    "job_id": "stable-provider-id",
                    "job_title": "Platform Engineer",
                    "employer_name": "Rapid Company",
                    "job_apply_link": "https://example.com/platform-role",
                })
            return FakeResponse({
                "job_id": "stable-provider-id",
                "job_title": "Updated Platform Engineer",
                "employer_name": "Rapid Company",
                "job_apply_link": "https://example.com/updated-platform-role",
            })

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        first_page = client.get(
            "/api/jobs/live",
            params={"page": 1, "limit": 1},
        )
        second_page = client.get(
            "/api/jobs/live",
            params={"page": 2, "limit": 1},
        )

        assert first_page.status_code == 200
        assert len(first_page.json()["jobs"]) == 1
        assert first_page.json()["has_more"] is True
        assert second_page.status_code == 200
        assert second_page.json()["source"] == "rapidapi"
        assert second_page.json()["jobs"] == []
        assert second_page.json()["has_more"] is True
        assert db.query(Job).count() == 1
        assert db.query(RapidApiJobIdentity).count() == 1
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_uses_remotive_and_arbeitnow_after_rapidapi_429(
    monkeypatch,
    caplog,
):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    posted_at = datetime.now(timezone.utc) - timedelta(days=2)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    calls = []

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self.payload

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, params, **_kwargs):
            calls.append((url, params))
            if "jsearch-ninja1" in url:
                response = httpx.Response(
                    429,
                    request=httpx.Request("GET", url),
                    text="quota exceeded",
                )
                raise httpx.HTTPStatusError(
                    "RapidAPI rate limit reached",
                    request=response.request,
                    response=response,
                )
            if "remotive.com" in url:
                return FakeResponse({"jobs": [{
                    "id": "remotive-python-1",
                    "title": "Python Software Engineer",
                    "company_name": "Remotive Company",
                    "candidate_required_location": "Worldwide",
                    "job_type": "full_time",
                    "description": (
                        "<p>Build Python and FastAPI services.</p>"
                        "<p>Experience Required: 3+ years</p>"
                    ),
                    "url": "https://remotive.com/jobs/remotive-python-1",
                    "tags": ["Python", "FastAPI"],
                    "publication_date": posted_at.isoformat(),
                    "expires_at": expires_at.isoformat(),
                }]})
            if "arbeitnow.com" in url:
                return FakeResponse({"data": [{
                    "id": "arbeitnow-python-1",
                    "title": "Python Platform Engineer",
                    "company_name": "Arbeitnow Company",
                    "location": "Berlin, Germany",
                    "job_types": ["contract"],
                    "description": (
                        "<p>Build Python platform software.</p>"
                        "<p>Minimum experience: 4</p>"
                    ),
                    "url": "https://arbeitnow.com/jobs/arbeitnow-python-1",
                    "tags": ["Python", "Docker"],
                    "created_at": posted_at.isoformat(),
                    "valid_through": expires_at.isoformat(),
                }]})
            raise AssertionError(f"Unexpected provider URL: {url}")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        with caplog.at_level(logging.WARNING, logger="routers.jobs"):
            response = client.get(
                "/api/jobs/live",
                params={"query": "python", "page": 1, "limit": 5},
            )

        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "remotive+arbeitnow"
        assert [job["company"] for job in payload["jobs"]] == [
            "Remotive Company",
            "Arbeitnow Company",
        ]
        remotive, arbeitnow = payload["jobs"]
        assert "Build Python and FastAPI services." in remotive["description"]
        assert remotive["experience_requirement"] == "3+ years"
        assert remotive["job_type"] == "Full-time"
        assert remotive["location"] == "Worldwide"
        assert remotive["is_live"] is True
        assert datetime.fromisoformat(
            remotive["posted_at"].replace("Z", "+00:00")
        ) == posted_at
        assert datetime.fromisoformat(
            remotive["expires_at"].replace("Z", "+00:00")
        ) == expires_at
        assert arbeitnow["experience_requirement"] == "4+ years"
        assert arbeitnow["job_type"] == "Contract"
        assert arbeitnow["location"] == "Berlin, Germany"
        assert arbeitnow["is_live"] is True
        assert datetime.fromisoformat(
            arbeitnow["posted_at"].replace("Z", "+00:00")
        ) == posted_at
        assert {skill.name for skill in db.query(Job).filter_by(
            id=remotive["id"]
        ).one().required_skills} == {"Python", "FastAPI"}
        assert {skill.name for skill in db.query(Job).filter_by(
            id=arbeitnow["id"]
        ).one().required_skills} == {"Python", "Docker"}
        assert any(
            "jsearch-ninja1.p.rapidapi.com/searchJobs" in url
            and params["page"] == 1
            for url, params in calls
        )
        assert ("https://remotive.com/api/remote-jobs", {"search": "python"}) in calls
        assert (
            "https://www.arbeitnow.com/api/job-board-api",
            {"page": 1},
        ) in calls
        assert "HTTP 429" in caplog.text
        assert "quota exceeded" in caplog.text
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_uses_public_provider_when_rapidapi_key_is_missing(monkeypatch):
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"jobs": [{
                "id": "remotive-no-key-1",
                "title": "Python Developer",
                "company_name": "Remotive Company",
                "candidate_required_location": "Remote",
                "description": "Build Python applications.",
                "url": "https://remotive.com/jobs/remotive-no-key-1",
                "tags": ["Python"],
            }]}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            calls.append(url)
            if "remotive.com" in url:
                return FakeResponse()
            if "arbeitnow.com" in url:
                raise httpx.ConnectError("Arbeitnow unavailable")
            pytest.fail("RapidAPI must be skipped when its key is missing")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get("/api/jobs/live", params={"query": "python"})
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "remotive"
        assert [job["title"] for job in payload["jobs"]] == ["Python Developer"]
        assert payload["jobs"][0]["posted_at"] is None
        assert "https://jsearch-ninja1.p.rapidapi.com/searchJobs" not in calls
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_does_not_use_database_when_rapidapi_succeeds_without_results(
    monkeypatch,
):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    existing_job = Job(
        title="Stored Python Engineer",
        company="Database Company",
        location="Remote",
    )

    class EmptyResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": []}

    class FailedAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            if "jsearch-ninja1" in url:
                return EmptyResponse()
            raise httpx.ConnectError("Public provider unavailable")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FailedAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch, [existing_job])

    try:
        response = client.get("/api/jobs/live", params={"query": "python"})
        assert response.status_code == 200
        assert response.json()["source"] == "rapidapi"
        assert response.json()["jobs"] == []
        assert db.query(Job).count() == 1
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_falls_back_to_database_when_rapidapi_key_is_missing(monkeypatch):
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    existing_job = Job(
        title="Python Engineer",
        company="Database Company",
        location="Remote",
        job_type="Full-time",
        description="Build Python applications.",
    )
    calls = []

    class FailedAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            calls.append(url)
            if "rapidapi" in url:
                pytest.fail("RapidAPI should not be called without a key")
            raise httpx.ConnectError("Public provider unavailable")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FailedAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch, [existing_job])

    try:
        response = client.get(
            "/api/jobs/live",
            params={"query": "python", "location": "remote"},
        )
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "fallback"
        assert [job["title"] for job in payload["jobs"]] == ["Python Engineer"]
        assert "https://remotive.com/api/remote-jobs" in calls
        assert "https://www.arbeitnow.com/api/job-board-api" in calls
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_falls_back_to_database_when_rapidapi_request_fails(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    existing_job = Job(
        title="Python Engineer",
        company="Database Company",
        location="Remote",
        job_type="Full-time",
        description="Build Python applications.",
    )

    class FailedAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, *_args, **_kwargs):
            raise httpx.ConnectError("RapidAPI unavailable")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FailedAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch, [existing_job])

    try:
        response = client.get("/api/jobs/live", params={"query": "python"})
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "fallback"
        assert [job["title"] for job in payload["jobs"]] == ["Python Engineer"]
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_excludes_expired_stale_and_closed_provider_listings(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    now = datetime.now(timezone.utc)
    posted_recently = now - timedelta(days=2)
    posted_stale = now - timedelta(days=31)
    expiration_past = now - timedelta(days=1)
    expiration_future = now + timedelta(days=7)
    records = [
        {
            "job_id": "valid",
            "job_title": "Current Python Engineer",
            "employer_name": "Current Company",
            "job_description": "Build Python services.",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "job_offer_expiration_datetime_utc": expiration_future.isoformat(),
        },
        {
            "job_id": "expired-datetime",
            "job_title": "Expired Date Engineer",
            "employer_name": "Expired Date Company",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "expires_at": expiration_past.isoformat(),
        },
        {
            "job_id": "expired-timestamp",
            "job_title": "Expired Timestamp Engineer",
            "employer_name": "Expired Timestamp Company",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "job_offer_expiration_timestamp": int(expiration_past.timestamp()),
        },
        {
            "job_id": "expired-valid-through",
            "job_title": "Expired Valid Through Engineer",
            "employer_name": "Expired Valid Through Company",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "valid_through": expiration_past.isoformat(),
        },
        {
            "job_id": "stale",
            "job_title": "Stale Python Engineer",
            "employer_name": "Stale Company",
            "job_posted_at_datetime_utc": posted_stale.isoformat(),
        },
        {
            "job_id": "expired-flag",
            "job_title": "Expired Flag Engineer",
            "employer_name": "Expired Flag Company",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "is_expired": True,
        },
        {
            "job_id": "closed-status",
            "job_title": "Closed Python Engineer",
            "employer_name": "Closed Company",
            "job_posted_at_datetime_utc": posted_recently.isoformat(),
            "status": "closed",
        },
    ]

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": records}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, *_args, **_kwargs):
            return FakeResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get(
            "/api/jobs/live",
            params={"query": "python", "limit": 20},
        )

        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "rapidapi"
        assert [job["title"] for job in payload["jobs"]] == [
            "Current Python Engineer",
        ]
        assert payload["jobs"][0]["is_live"] is True
        assert payload["jobs"][0]["expires_at"] is not None
        assert db.query(Job).count() == 1
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_jobs_supports_more_than_twenty_results_and_large_page_numbers(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    records = [{
        "job_id": "rapidapi-software-{0}".format(index),
        "job_title": "Software Engineer {0}".format(index),
        "employer_name": "Company {0}".format(index),
        "job_description": "Build software systems.",
        "job_apply_link": "https://example.com/jobs/{0}".format(index),
    } for index in range(25)]
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": records}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, _url, params, **_kwargs):
            calls.append(params)
            return FakeResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get(
            "/api/jobs/live",
            params={"query": "software", "page": 125, "limit": 30},
        )

        assert response.status_code == 200
        payload = response.json()
        assert payload["page"] == 125
        assert len(payload["jobs"]) == 25
        assert all(job["is_live"] for job in payload["jobs"])
        assert payload["has_more"] is False
        assert calls[0]["page"] == 125
        assert db.query(Job).count() == 25
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_standalone_live_jobs_scores_in_memory_without_jobs_table_queries(monkeypatch):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    posted_at = datetime.now(timezone.utc) - timedelta(days=2)
    client, db, engine = _create_live_jobs_client(monkeypatch)
    user = db.query(User).first()
    db.add(Resume(
        user_id=user.id,
        original_filename="resume.pdf",
        parsed_data={
            "skills": ["Python", "FastAPI"],
            "summary": "Backend engineer building Python APIs.",
            "experience_years": 5,
            "experience": [{
                "role": "Backend Engineer",
                "duration": "2021-2026",
                "responsibilities": ["Build and maintain APIs"],
            }],
            "projects": [{
                "name": "Python API platform",
                "technologies": ["Python", "FastAPI"],
            }],
        },
    ))
    db.commit()
    statements = []

    def record_statement(_connection, _cursor, statement, _parameters, _context, _many):
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record_statement)

    record = {
        "job_id": "standalone-backend-engineer",
        "job_title": "Backend Engineer",
        "employer_name": "Northstar",
        "job_location": "Remote, India",
        "job_description": (
            "<h2>About Northstar</h2><p>Northstar is a global company.</p>"
            "<h2>Responsibilities</h2><ul><li>Build Python APIs.</li></ul>"
            "<h2>Requirements</h2><p>3+ years of Python and FastAPI experience.</p>"
            "<h2>Our Culture</h2><p>We value collaboration.</p>"
        ),
        "job_required_skills": ["Python", "FastAPI"],
        "job_posted_at_datetime_utc": posted_at.isoformat(),
        "job_apply_link": "https://example.com/standalone-backend",
    }

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [record]}

    class EmptyBoardResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"jobs": []}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            if "jsearch-ninja1.p.rapidapi.com" in url:
                return FakeResponse()
            return EmptyBoardResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)

    try:
        response = client.get("/api/jobs/live/standalone")
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "rapidapi"
        assert len(payload["jobs"]) == 1
        job = payload["jobs"][0]
        assert job["is_live"] is True
        assert job["external_id"] == "standalone-backend-engineer"
        assert job["posted_at"] == posted_at.isoformat().replace("+00:00", "Z")
        assert job["ats_score"] is not None
        assert job["required_skills_match_score"] == 100
        assert "Build Python APIs." in job["description"]
        assert "Northstar is a global company" not in job["description"]
        assert "We value collaboration" not in job["description"]
        assert not any(
            re.search(
                r"\b(?:from|into|update|join)\s+[\"`]?(?:jobs|job_skills|rapidapi_job_identity)\b",
                statement,
                re.IGNORECASE,
            )
            for statement in statements
        )
    finally:
        event.remove(engine, "before_cursor_execute", record_statement)
        client.close()
        db.close()
        engine.dispose()


def test_standalone_live_jobs_falls_back_to_public_provider_without_persisting(
    monkeypatch,
):
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"jobs": [{
                "id": "public-python-engineer",
                "title": "Python Engineer",
                "company_name": "Public Company",
                "candidate_required_location": "Remote - India",
                "description": (
                    "<p>Public Company is a global company.</p>"
                    "<h2>What You'll Do</h2><p>Build Python applications.</p>"
                ),
                "url": "https://example.com/public-python",
            }]}

    class EmptyBoardResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"jobs": []}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            calls.append(url)
            if "remotive.com" in url:
                return FakeResponse()
            if "arbeitnow.com" in url:
                raise httpx.ConnectError("Arbeitnow unavailable")
            if "greenhouse.io" in url or "api.lever.co" in url:
                return EmptyBoardResponse()
            pytest.fail("RapidAPI must not be called without its key")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get("/api/jobs/live/standalone")
        assert response.status_code == 200
        payload = response.json()
        assert payload["source"] == "remotive"
        assert payload["jobs"][0]["title"] == "Python Engineer"
        assert payload["jobs"][0]["posted_at"] is None
        assert payload["jobs"][0]["description"] == (
            "What You'll Do\nBuild Python applications."
        )
        assert "https://remotive.com/api/remote-jobs" in calls
        assert "https://www.arbeitnow.com/api/job-board-api" in calls
        assert db.query(Job).count() == 0
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_standalone_live_jobs_prioritizes_indian_greenhouse_and_lever_roles(
    monkeypatch,
):
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    posted_at = datetime.now(timezone.utc) - timedelta(days=2)
    board_requests = []
    board_data = {
        "razorpay": {"jobs": [
            {
                "id": 101,
                "title": "Software Engineer Intern",
                "location": {"name": "Bengaluru, India"},
                "content": (
                    "<h2>About Us</h2><p>Razorpay powers payments.</p>"
                    "<h2>Responsibilities</h2><p>Build payment APIs.</p>"
                ),
                "absolute_url": "https://boards.greenhouse.io/razorpay/jobs/101",
            },
            {
                "id": 102,
                "title": "London Engineer",
                "location": {"name": "London, United Kingdom"},
                "content": "<p>Build systems.</p>",
                "absolute_url": "https://boards.greenhouse.io/razorpay/jobs/102",
            },
        ]},
        "browserstack": None,
        "postman": {"jobs": []},
        "phonepe": {"jobs": []},
        "groww": {"jobs": []},
        "cred": [{
            "id": "cred-201",
            "text": "Backend Engineer",
            "categories": {
                "location": "Chennai, India",
                "commitment": "Full-time",
            },
            "description": (
                "<h2>Responsibilities</h2><p>Design resilient services.</p>"
                "<h2>About CRED</h2><p>CRED is a community.</p>"
            ),
            "hostedUrl": "https://jobs.lever.co/cred/201",
            "createdAt": int(posted_at.timestamp() * 1000),
        }],
        "zepto": [{
            "id": "zepto-301",
            "text": "Remote Engineering Intern",
            "categories": {"location": "Remote - India"},
            "descriptionPlain": "Develop reliable software for customers.",
            "hostedUrl": "https://jobs.lever.co/zepto/301",
        }],
    }

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self.payload

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **kwargs):
            if "boards-api.greenhouse.io" in url:
                slug = url.split("/boards/")[1].split("/")[0]
                board_requests.append((url, kwargs.get("timeout")))
                if slug == "browserstack":
                    raise httpx.ReadTimeout("Board timed out")
                return FakeResponse(board_data[slug])
            if "api.lever.co" in url:
                slug = url.split("/postings/")[1].split("?")[0]
                board_requests.append((url, kwargs.get("timeout")))
                return FakeResponse(board_data[slug])
            if "remotive.com" in url:
                return FakeResponse({"jobs": []})
            if "arbeitnow.com" in url:
                return FakeResponse({"data": []})
            pytest.fail(f"Unexpected provider URL: {url}")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get(
            "/api/jobs/live/standalone",
            params={"query": "engineer"},
        )
        assert response.status_code == 200
        jobs = response.json()["jobs"]
        assert [job["title"] for job in jobs[:3]] == [
            "Software Engineer Intern",
            "Backend Engineer",
            "Remote Engineering Intern",
        ]
        greenhouse_job, lever_job, remote_job = jobs[:3]
        assert greenhouse_job["source"] == "Greenhouse India"
        assert greenhouse_job["company"] == "Razorpay"
        assert greenhouse_job["location"] == "Bengaluru, India"
        assert greenhouse_job["source_url"] == (
            "https://boards.greenhouse.io/razorpay/jobs/101"
        )
        assert greenhouse_job["apply_url"] == greenhouse_job["source_url"]
        assert greenhouse_job["posted_at"] is None
        assert "Build payment APIs." in greenhouse_job["description"]
        assert "Razorpay powers payments" not in greenhouse_job["description"]
        london_job = next(job for job in jobs if job["external_id"] == "102")
        assert london_job["location"] == "London, United Kingdom"
        assert lever_job["source"] == "Lever India"
        assert lever_job["company"] == "CRED"
        lever_posted_at = posted_at.replace(
            microsecond=(posted_at.microsecond // 1000) * 1000,
        )
        assert lever_job["posted_at"] == lever_posted_at.isoformat().replace(
            "+00:00",
            "Z",
        )
        assert remote_job["location"] == "Remote - India"
        assert all(timeout == 6.0 for _url, timeout in board_requests)
        assert len(board_requests) == 7
        assert db.query(Job).count() == 0
        cached_response = client.get(
            "/api/jobs/live/standalone",
            params={"query": "engineer"},
        )
        assert cached_response.status_code == 200
        assert len(board_requests) == 7
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_standalone_live_jobs_keeps_worldwide_and_non_india_listings(monkeypatch):
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    india_description = (
        "<h2>Responsibilities</h2><p>India only: build engineering systems.</p>"
    )
    remotive_jobs = [
        {
            "id": "india-city",
            "title": "India only Backend Engineer",
            "company_name": "India Company",
            "candidate_required_location": "Bengaluru, India",
            "description": india_description,
            "url": "https://example.com/india-city",
        },
        {
            "id": "india-remote-tag",
            "title": "India only Remote Engineer",
            "company_name": "India Company",
            "candidate_required_location": "Remote",
            "job_is_remote": True,
            "tags": ["India"],
            "description": india_description,
            "url": "https://example.com/india-remote",
        },
        {
            "id": "india-remote-ist",
            "title": "India only Remote Engineer",
            "company_name": "IST Company",
            "candidate_required_location": "Remote",
            "job_is_remote": True,
            "job_type": "IST timezone",
            "description": india_description,
            "url": "https://example.com/india-remote-ist",
        },
        {
            "id": "worldwide",
            "title": "India only Worldwide Engineer",
            "company_name": "Global Company",
            "candidate_required_location": "Worldwide",
            "description": india_description,
            "url": "https://example.com/worldwide",
        },
        {
            "id": "remote-unspecified",
            "title": "India only Remote Engineer",
            "company_name": "Remote Company",
            "candidate_required_location": "Remote",
            "description": india_description,
            "url": "https://example.com/remote-unspecified",
        },
        {
            "id": "mixed-location",
            "title": "India only Engineer",
            "company_name": "Mixed Company",
            "candidate_required_location": "Bengaluru, India / San Francisco, US",
            "description": india_description,
            "url": "https://example.com/mixed-location",
        },
        {
            "id": "token-boundary",
            "title": "India only Engineer",
            "company_name": "Token Company",
            "candidate_required_location": "Indianapolis, Indiana",
            "description": india_description,
            "url": "https://example.com/token-boundary",
        },
        {
            "id": "expired",
            "title": "India only Expired Engineer",
            "company_name": "Expired Company",
            "candidate_required_location": "London, UK",
            "is_expired": True,
            "description": india_description,
            "url": "https://example.com/expired",
        },
    ]
    arbeitnow_jobs = [
        {
            "id": "india-mumbai",
            "title": "India only Product Engineer",
            "company_name": "India Company",
            "location": "Mumbai, India",
            "description": india_description,
            "url": "https://example.com/india-mumbai",
        },
        {
            "id": "france",
            "title": "India only Product Engineer",
            "company_name": "France Company",
            "location": "Paris, France",
            "description": india_description,
            "url": "https://example.com/france",
        },
    ]

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self.payload

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            if "boards-api.greenhouse.io" in url:
                return FakeResponse({"jobs": []})
            if "api.lever.co" in url:
                return FakeResponse([])
            if "remotive.com" in url:
                return FakeResponse({"jobs": remotive_jobs})
            if "arbeitnow.com" in url:
                return FakeResponse({"data": arbeitnow_jobs})
            pytest.fail(f"Unexpected provider URL: {url}")

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)
    client, db, engine = _create_live_jobs_client(monkeypatch)

    try:
        response = client.get(
            "/api/jobs/live/standalone",
            params={"query": "India only"},
        )
        assert response.status_code == 200
        jobs = response.json()["jobs"]
        assert {job["external_id"] for job in jobs} == {
            "india-city",
            "india-remote-tag",
            "india-remote-ist",
            "worldwide",
            "remote-unspecified",
            "mixed-location",
            "token-boundary",
            "india-mumbai",
            "france",
        }
        remote_job = next(job for job in jobs if job["external_id"] == "india-remote-tag")
        assert remote_job["location"] == "Remote, India"
        ist_job = next(job for job in jobs if job["external_id"] == "india-remote-ist")
        assert ist_job["location"] == "Remote, India"
        assert next(job for job in jobs if job["external_id"] == "worldwide")["location"] == "Worldwide"
        assert next(job for job in jobs if job["external_id"] == "remote-unspecified")["location"] == "Remote"
        assert db.query(Job).count() == 0
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_standalone_live_job_cache_expires_and_rescores_for_current_resume(
    monkeypatch,
):
    monkeypatch.setenv("RAPIDAPI_KEY", "rapidapi-test-key")
    cache_clock = [1000.0]
    monkeypatch.setattr(
        jobs_router_module,
        "_live_jobs_cache_monotonic",
        lambda: cache_clock[0],
    )
    client, db, engine = _create_live_jobs_client(monkeypatch)
    user = db.query(User).first()
    resume = Resume(
        user_id=user.id,
        original_filename="resume.pdf",
        parsed_data={
            "skills": ["Python", "FastAPI"],
            "summary": "Backend engineer building APIs.",
            "experience_years": 5,
            "experience": [{"role": "Backend Engineer", "duration": "2021-2026"}],
            "projects": [{"name": "Python API", "technologies": ["Python", "FastAPI"]}],
        },
    )
    db.add(resume)
    db.commit()
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [{
                "job_id": "cached-backend-engineer",
                "job_title": "TTL Backend Engineer",
                "employer_name": "Cache Test Co",
                "job_location": "Bengaluru, India",
                "job_description": (
                    "<h2>Responsibilities</h2><p>Build Python APIs with FastAPI.</p>"
                ),
                "job_required_skills": ["Python", "FastAPI"],
            }]}

    class EmptyBoardResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"jobs": []}

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url, **_kwargs):
            if "jsearch-ninja1.p.rapidapi.com" in url:
                calls.append(1)
                return FakeResponse()
            return EmptyBoardResponse()

    monkeypatch.setattr("routers.jobs.httpx.AsyncClient", FakeAsyncClient)

    try:
        params = {"query": "TTL backend"}
        first_response = client.get("/api/jobs/live/standalone", params=params)
        assert first_response.status_code == 200
        first_score = first_response.json()["jobs"][0]["ats_score"]
        assert first_score is not None
        assert len(calls) == 1

        resume.parsed_data = {"skills": ["Accounting"]}
        db.commit()
        cached_response = client.get("/api/jobs/live/standalone", params=params)
        assert cached_response.status_code == 200
        assert cached_response.json()["jobs"][0]["ats_score"] is None
        assert len(calls) == 1

        cache_clock[0] += 901
        expired_response = client.get("/api/jobs/live/standalone", params=params)
        assert expired_response.status_code == 200
        assert len(calls) == 2
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_job_actions_create_one_job_and_upsert_application_status(monkeypatch):
    client, db, engine = _create_live_jobs_client(monkeypatch)
    user = db.query(User).first()
    payload = {
        "job_id": "rapidapi:external-hash",
        "title": "Live Backend Engineer",
        "company": "On-Demand Co",
        "location": "Remote",
        "job_type": "Full-time",
        "experience_requirement": "3+ years",
        "description": "Build Python APIs with FastAPI.",
        "skills": ["Python", "FastAPI"],
        "apply_url": "https://example.com/live-backend",
        "source": "rapidapi",
        "external_id": "rapidapi:external-hash",
        "ats_score": 87,
    }

    try:
        saved = client.post(
            "/api/applications/live",
            json={**payload, "status": "saved"},
        )
        assert saved.status_code == 200
        saved_record = saved.json()
        assert saved_record["status"] == "saved"
        assert isinstance(saved_record["job_id"], int)
        saved_notes = json.loads(saved_record["notes"])
        assert saved_notes["_careerpath_live_job"]["ats_score"] == 87

        applied = client.post(
            "/api/applications/live",
            json={**payload, "status": "applied"},
        )
        assert applied.status_code == 200
        assert applied.json()["id"] == saved_record["id"]
        assert applied.json()["job_id"] == saved_record["job_id"]
        assert applied.json()["status"] == "applied"
        assert db.query(Job).count() == 1
        assert db.query(Application).count() == 1
        assert {skill.name for skill in db.query(Job).first().required_skills} == {
            "Python",
            "FastAPI",
        }

        applications = client.get(f"/api/applications/user/{user.id}")
        assert applications.status_code == 200
        assert len(applications.json()) == 1
        assert applications.json()[0]["status"] == "applied"
        assert json.loads(applications.json()[0]["notes"])["_careerpath_live_job"][
            "ats_score"
        ] == 87
    finally:
        client.close()
        db.close()
        engine.dispose()


def test_live_job_action_reuses_matching_job_title_and_company(monkeypatch):
    existing_job = Job(
        title="Existing Backend Engineer",
        company="Known Company",
        location="Remote",
    )
    client, db, engine = _create_live_jobs_client(monkeypatch, [existing_job])
    payload = {
        "job_id": "remotive:external-id",
        "title": "existing backend engineer",
        "company": "known company",
        "apply_url": "https://example.com/existing-job",
        "source": "remotive",
        "external_id": "remotive:external-id",
        "status": "saved",
    }

    try:
        response = client.post("/api/applications/live", json=payload)
        assert response.status_code == 200
        assert response.json()["job_id"] == existing_job.id
        assert db.query(Job).count() == 1
        db.refresh(existing_job)
        assert existing_job.source_url == "https://example.com/existing-job"
    finally:
        client.close()
        db.close()
        engine.dispose()
