
import asyncio
import copy
import hashlib
import html
import logging
import os
import re
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from job_fit import calculate_job_fit
from job_normalizer import clean_job_description, normalize_job_record
from job_parser import append_experience_requirement, normalize_skill_list
from models import Job, RapidApiJobIdentity, Resume, Skill, User
from schemas import JobCreate, JobResponse, JobSkillCreate, SkillResponse
from security import get_current_user

logger = logging.getLogger(__name__)
DEFAULT_RAPIDAPI_HOST = "jsearch-ninja1.p.rapidapi.com"
REMOTIVE_API_URL = "https://remotive.com/api/remote-jobs"
ARBEITNOW_API_URL = "https://www.arbeitnow.com/api/job-board-api"
GREENHOUSE_BOARD_URL = "https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true"
LEVER_BOARD_URL = "https://api.lever.co/v0/postings/{slug}?mode=json"
INDIAN_GREENHOUSE_BOARDS = (
    ("razorpay", "Razorpay"),
    ("browserstack", "BrowserStack"),
    ("postman", "Postman"),
    ("phonepe", "PhonePe"),
    ("groww", "Groww"),
)
INDIAN_LEVER_BOARDS = (
    ("cred", "CRED"),
    ("zepto", "Zepto"),
)
INDIAN_PROVIDER_LABELS = {
    "greenhouse_india": "Greenhouse India",
    "lever_india": "Lever India",
}
INDIA_LOCATION_PATTERN = re.compile(
    r"\b(?:delhi\s+ncr|new\s+delhi|tamil\s+nadu|thiruvananthapuram|"
    r"tiruchirappalli|coimbatore|bengaluru|bangalore|chennai|mumbai|"
    r"hyderabad|ahmedabad|gurgaon|gurugram|kolkata|jaipur|kochi|"
    r"trichy|madurai|karnataka|maharashtra|telangana|noida|pune|ist|"
    r"delhi|india)\b",
    re.IGNORECASE,
)
NON_INDIA_LOCATION_PATTERN = re.compile(
    r"\b(?:worldwide|global|anywhere|apac|u\.s\.a?\.?|usa|"
    r"united\s+states(?:\s+of\s+america)?|us|uk|united\s+kingdom|"
    r"germany|france|europe|eu|european\s+union|canada|australia|"
    r"singapore|japan|china|brazil|mexico|south\s+africa|"
    r"united\s+arab\s+emirates|uae)\b",
    re.IGNORECASE,
)
REMOTE_LOCATION_PATTERN = re.compile(
    r"\bremote\b",
    re.IGNORECASE,
)
LIVE_JOBS_CACHE_TTL_SECONDS = 900
LIVE_JOBS_CACHE_MAX_ENTRIES = 256
_LIVE_JOBS_CACHE_LOCK = Lock()
_LIVE_JOBS_CACHE: dict[
    tuple[str, str, int, int, str, str],
    tuple[float, str, list[tuple[str, dict]], bool],
] = {}
_live_jobs_cache_monotonic = time.monotonic

router = APIRouter(
    prefix="/api/jobs",
    tags=["Jobs"]
)


class LiveJobItem(JobResponse):
    posted_at: datetime | None = None
    expires_at: datetime | None = None
    is_live: bool = False


class LiveJobsResponse(BaseModel):
    source: Literal[
        "rapidapi",
        "remotive",
        "arbeitnow",
        "remotive+arbeitnow",
        "fallback",
    ]
    jobs: list[LiveJobItem]
    page: int
    num_pages: int
    has_more: bool


class StandaloneLiveJobItem(BaseModel):
    id: str
    external_id: str | None = None
    source: str
    title: str
    company: str
    location: str
    job_type: str
    experience_requirement: str
    description: str
    source_url: str | None = None
    apply_url: str | None = None
    skills: list[str]
    posted_at: datetime | None = None
    expires_at: datetime | None = None
    is_live: bool = True
    provider: str
    required_skills_match_score: int
    semantic_role_fit_score: int | None = None
    experience_project_relevance_score: int | None = None
    ats_score: int | None = None
    score_basis: str


class StandaloneLiveJobsResponse(BaseModel):
    source: str
    jobs: list[StandaloneLiveJobItem]
    page: int
    limit: int
    has_more: bool


# API 1: Add a new job
@router.post("/", response_model=JobResponse)
def create_job(
    job_data: JobCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    normalized = normalize_job_record(job_data.model_dump())
    new_job = Job(
        title=normalized["title"],
        company=normalized["company"],
        location=normalized["location"],
        job_type=normalized["job_type"],
        description=append_experience_requirement(
            normalized["description"],
            normalized["experience"],
        ),
        source_url=normalized["source_url"],
    )

    for skill_name in normalized["skills"]:
        skill = (
            db.query(Skill)
            .filter(func.lower(Skill.name) == skill_name.casefold())
            .first()
        )
        if skill is None:
            skill = Skill(name=skill_name)
        new_job.required_skills.append(skill)

    db.add(new_job)
    db.commit()
    db.refresh(new_job)

    return new_job


# API 2: View and filter jobs
@router.get("/", response_model=list[JobResponse])
def get_jobs(
    search: str | None = None,
    location: str | None = None,
    job_type: str | None = None,
    db: Session = Depends(get_db)
):
    query = db.query(Job)

    if search:
        query = query.filter(
            (Job.title.ilike(f"%{search}%")) |
            (Job.company.ilike(f"%{search}%"))
        )

    if location:
        query = query.filter(
            Job.location.ilike(f"%{location}%")
        )

    if job_type:
        query = query.filter(
            Job.job_type.ilike(f"%{job_type}%")
        )

    jobs = query.order_by(Job.id.desc()).all()
    for job in jobs:
        normalized = normalize_job_record({
            "title": job.title,
            "company": job.company,
            "location": job.location,
            "job_type": job.job_type,
            "description": job.description,
            "source_url": job.source_url,
            "experience_requirement": job.experience_requirement,
        })
        job.location = normalized["location"]
        job.job_type = normalized["job_type"]
        job.description = append_experience_requirement(
            normalized["description"],
            normalized["experience"],
        )

    return jobs


def _database_jobs(
    db: Session,
    query: str,
    location: str | None,
    page: int,
    limit: int,
    num_pages: int,
) -> list[Job]:
    jobs_query = db.query(Job)
    if query:
        jobs_query = jobs_query.filter(
            (Job.title.ilike(f"%{query}%"))
            | (Job.company.ilike(f"%{query}%"))
        )
    if location:
        jobs_query = jobs_query.filter(Job.location.ilike(f"%{location}%"))
    return (
        jobs_query.order_by(Job.id.desc())
        .offset((page - 1) * limit)
        .limit(limit * num_pages)
        .all()
    )


def _provider_jobs(payload: object) -> list[dict]:
    if isinstance(payload, list):
        if all(isinstance(item, dict) for item in payload):
            return payload
        raise ValueError("Job provider returned an invalid jobs list.")

    if isinstance(payload, dict):
        for key in ("data", "jobs", "results", "job_results"):
            result = payload.get(key)
            if isinstance(result, list):
                return _provider_jobs(result)
            if isinstance(result, dict):
                for nested_key in ("data", "jobs", "results", "job_results"):
                    nested_result = result.get(nested_key)
                    if isinstance(nested_result, list):
                        return _provider_jobs(nested_result)

    raise ValueError("Job provider response did not contain a jobs list.")


def _is_true_flag(value: object) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    return isinstance(value, str) and value.strip().casefold() in {
        "true",
        "yes",
        "1",
        "expired",
    }


def _is_false_flag(value: object) -> bool:
    if isinstance(value, bool):
        return not value
    if isinstance(value, str):
        return value.strip().casefold() in {"false", "no", "0", "inactive"}
    return False


def _parse_utc_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _filter_expired_or_stale_jobs(
    raw_jobs: list[dict],
    now: datetime,
) -> list[dict]:
    fresh_jobs = []
    stale_before = now - timedelta(days=30)
    expired_statuses = {
        "archived",
        "cancelled",
        "canceled",
        "closed",
        "expired",
        "filled",
        "inactive",
        "removed",
    }

    for raw_job in raw_jobs:
        if any(_is_true_flag(raw_job.get(flag)) for flag in (
            "is_expired",
            "job_is_expired",
            "expired",
        )):
            continue
        if "is_active" in raw_job and _is_false_flag(raw_job["is_active"]):
            continue

        status = raw_job.get("status") or raw_job.get("job_status")
        status_words = set(re.sub(
            r"[^a-z0-9]+",
            " ",
            str(status or "").casefold(),
        ).split())
        if status_words & expired_statuses:
            continue

        normalized = normalize_job_record(raw_job)
        expires_at = _parse_utc_timestamp(normalized["expires_at"])
        posted_at = _parse_utc_timestamp(normalized["posted_at"])
        if expires_at is not None and expires_at < now:
            continue
        if posted_at is not None and posted_at < stale_before:
            continue
        fresh_jobs.append(raw_job)

    return fresh_jobs


def _plain_job_description(value: object) -> str:
    if not isinstance(value, str):
        return ""
    text = re.sub(r"(?i)<br\s*/?>|</(?:p|div|li|h[1-6])\s*>", "\n", value)
    text = re.sub(r"<[^>]+>", " ", text)
    return html.unescape(text).strip()


def _filter_public_provider_jobs(
    raw_jobs: list[dict],
    query: str,
    location: str | None,
    match_query: bool,
) -> list[dict]:
    query_terms = _normalize_identity_text(query).split()
    requested_location = _normalize_identity_text(location)
    filtered_jobs = []

    for raw_job in raw_jobs:
        normalized_job = dict(raw_job)
        normalized_job["description"] = _plain_job_description(
            raw_job.get("description") or raw_job.get("job_description")
        )
        normalized = normalize_job_record(normalized_job)
        if not normalized["title"] or not normalized["company"]:
            continue

        if match_query and query_terms:
            searchable = _normalize_identity_text(" ".join((
                normalized["title"],
                normalized["company"],
                normalized["location"],
                normalized["description"],
                " ".join(normalized["skills"]),
            )))
            if not all(term in searchable for term in query_terms):
                continue

        if requested_location and requested_location not in _normalize_identity_text(
            normalized["location"]
        ):
            continue

        filtered_jobs.append(normalized_job)

    return filtered_jobs


async def _request_provider_jobs(
    client: httpx.AsyncClient,
    provider: str,
    url: str,
    params: dict[str, str | int],
    headers: dict[str, str] | None = None,
) -> list[dict] | None:
    try:
        request_options = {"params": params}
        if headers:
            request_options["headers"] = headers
        response = await client.get(url, **request_options)
        response.raise_for_status()
        return _provider_jobs(response.json())
    except httpx.HTTPStatusError as error:
        response = error.response
        detail = response.text.strip() or str(error)
        logger.warning(
            "%s job search failed with HTTP %s (%s): %s",
            provider,
            response.status_code,
            response.reason_phrase,
            detail,
        )
    except httpx.HTTPError as error:
        logger.warning(
            "%s job search failed with %s: %s",
            provider,
            type(error).__name__,
            error,
        )
    except ValueError as error:
        logger.warning("%s job search returned an invalid response: %s", provider, error)
    return None


def _location_value_text(value: object) -> str:
    if isinstance(value, dict):
        return _location_value_text(value.get("name") or value.get("location") or "")
    if isinstance(value, (list, tuple, set)):
        return ", ".join(
            text
            for text in (_location_value_text(part) for part in value)
            if text
        )
    return value.strip() if isinstance(value, str) else ""


def _india_location_for_job(raw_job: dict) -> str | None:
    categories = raw_job.get("categories")
    categories = categories if isinstance(categories, dict) else {}
    location_fields = (
        "location",
        "job_location",
        "candidate_required_location",
        "Location",
        "city",
        "job_city",
        "state",
        "job_state",
        "country",
        "job_country",
    )
    location_values = [
        raw_job.get(field)
        for field in location_fields
    ]
    location_values.append(categories.get("location"))
    location_parts = list(dict.fromkeys(
        text
        for text in (_location_value_text(value) for value in location_values)
        if text
    ))
    location_text = ", ".join(location_parts)
    primary_location = next((
        _location_value_text(raw_job.get(field))
        for field in location_fields
        if _location_value_text(raw_job.get(field))
    ), "")

    remote_context = " ".join(
        text
        for text in (
            _location_value_text(raw_job.get(field))
            for field in (
                "job_type",
                "job_employment_type",
                "job_types",
                "employment_type",
                "workplaceType",
                "remote_location",
                "remote_tag",
                "remote",
                "is_remote",
                "job_is_remote",
                "tags",
                "job_tags",
            )
        )
        if text
    )
    combined_context = f"{location_text} {remote_context}"
    if NON_INDIA_LOCATION_PATTERN.search(combined_context):
        return None

    if INDIA_LOCATION_PATTERN.search(primary_location):
        return primary_location
    if INDIA_LOCATION_PATTERN.search(location_text):
        if REMOTE_LOCATION_PATTERN.search(location_text):
            return "Remote, India"
        return location_text

    has_remote = bool(
        REMOTE_LOCATION_PATTERN.search(location_text)
        or REMOTE_LOCATION_PATTERN.search(remote_context)
        or any(_is_true_flag(raw_job.get(field)) for field in (
            "remote",
            "is_remote",
            "job_is_remote",
        ))
    )
    if has_remote and INDIA_LOCATION_PATTERN.search(remote_context):
        return "Remote, India"
    return None


def _normalize_company_board_job(
    raw_job: dict,
    company: str,
) -> dict | None:
    categories = raw_job.get("categories")
    categories = categories if isinstance(categories, dict) else {}
    raw_location = raw_job.get("location")
    if isinstance(raw_location, dict):
        raw_location = raw_location.get("name") or raw_location.get("location")
    location = raw_location or categories.get("location")
    if isinstance(location, (list, tuple, set)):
        location = ", ".join(str(part) for part in location)
    job_type = (
        categories.get("commitment")
        or raw_job.get("commitment")
        or raw_job.get("employmentType")
        or raw_job.get("job_type")
    )
    normalized_india_location = _india_location_for_job({
        **raw_job,
        "location": location,
        "job_type": job_type,
    })
    normalized_location = normalized_india_location or _location_value_text(location)

    title = raw_job.get("title") or raw_job.get("text")
    if not isinstance(title, str) or not title.strip():
        return None

    description = (
        raw_job.get("content")
        or raw_job.get("description")
        or raw_job.get("descriptionPlain")
        or raw_job.get("descriptionBody")
        or ""
    )
    description = clean_job_description(
        description if isinstance(description, str) else ""
    )
    posted_at = (
        raw_job.get("created_at")
        or raw_job.get("createdAt")
        or raw_job.get("publishedAt")
        or raw_job.get("publication_date")
    )
    skills = raw_job.get("skills") or raw_job.get("tags") or []
    return {
        "id": raw_job.get("id"),
        "job_id": raw_job.get("id"),
        "title": title.strip(),
        "company": company,
        "location": normalized_location,
        "job_type": job_type,
        "description": description,
        "source_url": raw_job.get("absolute_url") or raw_job.get("hostedUrl"),
        "skills": skills,
        "posted_at": posted_at,
        "created_at": posted_at,
    }


async def _request_indian_company_board_jobs(
    client: httpx.AsyncClient,
    provider: str,
    slug: str,
    company: str,
) -> list[dict] | None:
    if provider == "greenhouse_india":
        url = GREENHOUSE_BOARD_URL.format(slug=slug)
    else:
        url = LEVER_BOARD_URL.format(slug=slug)

    try:
        response = await client.get(url, timeout=6.0)
        response.raise_for_status()
        board_jobs = _provider_jobs(response.json())
    except httpx.HTTPStatusError as error:
        logger.warning(
            "%s board %s failed with HTTP %s",
            provider,
            slug,
            error.response.status_code,
        )
        return None
    except httpx.HTTPError as error:
        logger.warning(
            "%s board %s failed with %s",
            provider,
            slug,
            type(error).__name__,
        )
        return None
    except (TypeError, ValueError) as error:
        logger.warning("%s board %s returned invalid jobs: %s", provider, slug, error)
        return None

    normalized_jobs = []
    for raw_job in board_jobs:
        normalized = _normalize_company_board_job(raw_job, company)
        if normalized is not None:
            normalized_jobs.append(normalized)
    return normalized_jobs


def _normalize_identity_text(value: str | None) -> str:
    normalized = unicodedata.normalize("NFKC", value or "").casefold()
    return " ".join(re.sub(r"[^\w]+", " ", normalized).split())


def _normalize_job_url(value: str | None) -> str:
    if not value:
        return ""
    parts = urlsplit(value.strip())
    if not parts.scheme and not parts.netloc:
        return value.strip().rstrip("/").casefold()

    query = sorted(
        (key, item)
        for key, item in parse_qsl(parts.query, keep_blank_values=True)
        if not key.casefold().startswith("utm_")
        and key.casefold() not in {"ref", "source", "trackingid"}
    )
    path = parts.path.rstrip("/")
    return urlunsplit((
        parts.scheme.casefold(),
        parts.netloc.casefold(),
        path,
        urlencode(query),
        "",
    ))


def _provider_job_id(raw_job: dict) -> str | None:
    for key in ("job_id", "jobId", "external_job_id", "job_external_id", "job_uid", "id"):
        value = raw_job.get(key)
        if isinstance(value, (str, int)) and not isinstance(value, bool):
            external_job_id = str(value).strip()
            if external_job_id:
                return external_job_id[:255]
    return None


def _persist_fresh_live_jobs(
    db: Session,
    raw_jobs: list[dict],
    limit: int,
    provider: str,
) -> list[LiveJobItem]:
    jobs: list[LiveJobItem] = []
    skills_by_name = {}
    existing_jobs = db.query(Job).all()
    jobs_by_url = {}
    jobs_by_title_company = {}
    existing_urls = set()
    existing_title_companies = set()
    for job in existing_jobs:
        url_key = _normalize_job_url(job.source_url)
        title_company_key = (
            _normalize_identity_text(job.title),
            _normalize_identity_text(job.company),
        )
        if url_key:
            existing_urls.add(url_key)
            jobs_by_url.setdefault(url_key, job)
        if all(title_company_key):
            existing_title_companies.add(title_company_key)
            jobs_by_title_company.setdefault(title_company_key, job)

    external_ids = {
        external_id
        for (external_id,) in db.query(RapidApiJobIdentity.external_job_id)
        .filter(RapidApiJobIdentity.provider == provider)
        .all()
    }
    batch_external_ids = set()
    batch_urls = set()
    batch_title_companies = set()

    for raw_job in raw_jobs[:limit]:
        normalized = normalize_job_record(raw_job)
        if not normalized["title"] or not normalized["company"]:
            continue

        external_job_id = _provider_job_id(raw_job)
        url_key = _normalize_job_url(normalized["source_url"])
        title_company_key = (
            _normalize_identity_text(normalized["title"]),
            _normalize_identity_text(normalized["company"]),
        )
        existing_job = (
            jobs_by_url.get(url_key)
            or jobs_by_title_company.get(title_company_key)
        )
        is_duplicate = (
            (external_job_id is not None and (
                external_job_id in external_ids
                or external_job_id in batch_external_ids
            ))
            or (url_key and (url_key in existing_urls or url_key in batch_urls))
            or (
                all(title_company_key)
                and (
                    title_company_key in existing_title_companies
                    or title_company_key in batch_title_companies
                )
            )
        )
        if external_job_id:
            batch_external_ids.add(external_job_id)
        if url_key:
            batch_urls.add(url_key)
        if all(title_company_key):
            batch_title_companies.add(title_company_key)

        if is_duplicate:
            if (
                external_job_id
                and external_job_id not in external_ids
                and existing_job is not None
            ):
                db.add(RapidApiJobIdentity(
                    provider=provider,
                    external_job_id=external_job_id,
                    job_id=existing_job.id,
                ))
                external_ids.add(external_job_id)
            continue

        job = Job(
            title=normalized["title"],
            company=normalized["company"],
            location=normalized["location"],
            job_type=normalized["job_type"],
            description=append_experience_requirement(
                normalized["description"],
                normalized["experience"],
            ),
            source_url=normalized["source_url"],
        )

        required_skills = []
        for skill_name in normalized["skills"]:
            skill_key = skill_name.casefold()
            skill = skills_by_name.get(skill_key)
            if skill is None:
                skill = (
                    db.query(Skill)
                    .filter(func.lower(Skill.name) == skill_key)
                    .first()
                )
                if skill is None:
                    skill = Skill(name=skill_name)
                    db.add(skill)
                    db.flush()
                skills_by_name[skill_key] = skill
            required_skills.append(skill)
        job.required_skills = required_skills

        db.add(job)
        db.flush()
        if external_job_id:
            db.add(RapidApiJobIdentity(
                provider=provider,
                external_job_id=external_job_id,
                job_id=job.id,
            ))
            external_ids.add(external_job_id)
        if url_key:
            existing_urls.add(url_key)
            jobs_by_url[url_key] = job
        if all(title_company_key):
            existing_title_companies.add(title_company_key)
            jobs_by_title_company[title_company_key] = job
        jobs.append(LiveJobItem.model_validate({
            **JobResponse.model_validate(job).model_dump(),
            "posted_at": normalized["posted_at"],
            "expires_at": normalized["expires_at"],
            "is_live": True,
        }))

    db.commit()
    return jobs


def _resume_skills(resume_data: dict) -> list[str]:
    ai_analysis = resume_data.get("ai_analysis")
    structured = (
        ai_analysis.get("structured_resume")
        if isinstance(ai_analysis, dict) else None
    )
    skills = resume_data.get("skills")
    if not isinstance(skills, list) and isinstance(structured, dict):
        skills = structured.get("skills")
    return [
        skill if isinstance(skill, str) else
        skill.get("name") or skill.get("skill_name") or ""
        for skill in skills
        if isinstance(skill, (str, dict))
    ] if isinstance(skills, list) else []


def _standalone_live_job(
    raw_job: dict,
    provider: str,
    resume_data: dict,
) -> StandaloneLiveJobItem | None:
    normalized = normalize_job_record(raw_job)
    if not normalized["title"] or not normalized["company"]:
        return None

    description = clean_job_description(normalized["description"])
    skills = normalized["skills"]
    resume_skills = _resume_skills(resume_data)
    normalized_resume_skills = set(normalize_skill_list(resume_skills))
    matched_skills = []
    for skill in skills:
        normalized_skill = normalize_skill_list([skill])
        if normalized_skill and normalized_skill[0] in normalized_resume_skills:
            matched_skills.append(skill)
    fit = calculate_job_fit(
        resume_data,
        normalized["title"],
        description,
        skills,
        matched_skills,
        normalized["experience"],
        role=normalized["title"],
    )
    identity = _provider_job_id(raw_job) or normalized["source_url"] or (
        f"{normalized['title']}:{normalized['company']}"
    )
    stable_id = hashlib.sha256(
        f"{provider}:{identity}".encode("utf-8")
    ).hexdigest()[:24]
    provider_label = INDIAN_PROVIDER_LABELS.get(provider, provider)

    return StandaloneLiveJobItem(
        id=f"{provider}:{stable_id}",
        external_id=identity,
        source=provider_label,
        title=normalized["title"],
        company=normalized["company"],
        location=normalized["location"],
        job_type=normalized["job_type"],
        experience_requirement=normalized["experience"],
        description=description,
        source_url=normalized["source_url"],
        apply_url=normalized["source_url"],
        skills=skills,
        posted_at=normalized["posted_at"],
        expires_at=normalized["expires_at"],
        is_live=True,
        provider=provider_label,
        required_skills_match_score=fit["required_skills_match_score"],
        semantic_role_fit_score=fit["semantic_role_fit_score"],
        experience_project_relevance_score=fit["experience_project_relevance_score"],
        ats_score=fit["ats_score"],
        score_basis=fit["score_basis"],
    )


def _standalone_matching_raw_jobs(
    raw_jobs: list[dict],
    query: str,
    location: str | None,
) -> list[dict]:
    query_terms = _normalize_identity_text(query).split()
    requested_location = _normalize_identity_text(location)
    matches = []
    seen = set()

    for raw_job in raw_jobs:
        normalized_job = dict(raw_job)
        india_location = _india_location_for_job(raw_job)
        if india_location is not None:
            normalized_job["location"] = india_location
        normalized = normalize_job_record(normalized_job)
        if not normalized["title"] or not normalized["company"]:
            continue
        searchable = _normalize_identity_text(" ".join((
            normalized["title"],
            normalized["company"],
            normalized["location"],
            clean_job_description(normalized["description"]),
            " ".join(normalized["skills"]),
        )))
        if query_terms and not all(term in searchable for term in query_terms):
            continue
        if requested_location and requested_location not in _normalize_identity_text(
            normalized["location"]
        ):
            continue
        identity = _normalize_job_url(normalized["source_url"]) or (
            _normalize_identity_text(normalized["title"]),
            _normalize_identity_text(normalized["company"]),
        )
        if identity in seen:
            continue
        seen.add(identity)
        matches.append(normalized_job)
    return matches


def _dedupe_standalone_jobs(
    candidates: list[tuple[str, dict]],
    limit: int | None = None,
) -> list[tuple[str, dict]]:
    unique_jobs = []
    seen = set()
    for provider, raw_job in candidates:
        normalized = normalize_job_record(raw_job)
        identity = _normalize_job_url(normalized["source_url"]) or (
            _normalize_identity_text(normalized["title"]),
            _normalize_identity_text(normalized["company"]),
        )
        if identity in seen:
            continue
        seen.add(identity)
        unique_jobs.append((provider, raw_job))
        if limit is not None and len(unique_jobs) >= limit:
            break
    return unique_jobs


def _live_jobs_cache_key(
    query: str,
    location: str | None,
    page: int,
    limit: int,
    rapidapi_configured: bool,
    rapidapi_host: str,
) -> tuple[str, str, int, int, str, str]:
    return (
        query.casefold(),
        (location or "").casefold(),
        page,
        limit,
        "rapidapi" if rapidapi_configured else "public",
        rapidapi_host.casefold(),
    )


def _get_cached_live_jobs(
    key: tuple[str, str, int, int, str, str],
) -> tuple[str, list[tuple[str, dict]], bool] | None:
    now = _live_jobs_cache_monotonic()
    with _LIVE_JOBS_CACHE_LOCK:
        expired_keys = [
            cache_key
            for cache_key, entry in _LIVE_JOBS_CACHE.items()
            if entry[0] <= now
        ]
        for cache_key in expired_keys:
            _LIVE_JOBS_CACHE.pop(cache_key, None)

        entry = _LIVE_JOBS_CACHE.get(key)
        if entry is None:
            return None
        return entry[1], copy.deepcopy(entry[2]), entry[3]


def _cache_live_jobs(
    key: tuple[str, str, int, int, str, str],
    source: str,
    raw_jobs: list[tuple[str, dict]],
    has_more: bool,
) -> None:
    now = _live_jobs_cache_monotonic()
    with _LIVE_JOBS_CACHE_LOCK:
        expired_keys = [
            cache_key
            for cache_key, entry in _LIVE_JOBS_CACHE.items()
            if entry[0] <= now
        ]
        for cache_key in expired_keys:
            _LIVE_JOBS_CACHE.pop(cache_key, None)
        if key not in _LIVE_JOBS_CACHE and len(_LIVE_JOBS_CACHE) >= LIVE_JOBS_CACHE_MAX_ENTRIES:
            _LIVE_JOBS_CACHE.pop(next(iter(_LIVE_JOBS_CACHE)))
        _LIVE_JOBS_CACHE[key] = (
            now + LIVE_JOBS_CACHE_TTL_SECONDS,
            source,
            copy.deepcopy(raw_jobs),
            has_more,
        )


def _score_cached_live_jobs(
    raw_jobs: list[tuple[str, dict]],
    resume_data: dict,
    now: datetime,
    limit: int,
) -> list[StandaloneLiveJobItem]:
    scored_jobs = []
    for provider, raw_job in raw_jobs:
        if not _filter_expired_or_stale_jobs([raw_job], now):
            continue
        normalized_raw_job = dict(raw_job)
        india_location = _india_location_for_job(raw_job)
        if india_location is not None:
            normalized_raw_job["location"] = india_location
        job = _standalone_live_job(normalized_raw_job, provider, resume_data)
        if job is not None:
            scored_jobs.append(job)
        if len(scored_jobs) >= limit:
            break
    return scored_jobs


@router.get(
    "/live",
    response_model=LiveJobsResponse,
    dependencies=[Depends(get_current_user)],
)
async def get_live_jobs(
    query: str | None = Query(default=None, min_length=1, max_length=200),
    location: str | None = Query(default=None, max_length=150),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    num_pages: int = Query(default=1, ge=1, le=10),
    db: Session = Depends(get_db),
) -> LiveJobsResponse:
    normalized_query = query.strip() if query and query.strip() else ""
    normalized_location = location.strip() if location and location.strip() else None
    provider_query = normalized_query or "software engineer"
    api_key = os.getenv("RAPIDAPI_KEY", "").strip()
    rapidapi_host = os.getenv("RAPIDAPI_HOST", DEFAULT_RAPIDAPI_HOST).strip()
    rapidapi_host = rapidapi_host or DEFAULT_RAPIDAPI_HOST
    batch_size = limit * num_pages
    now = datetime.now(timezone.utc)
    rapidapi_jobs: list[dict] | None = None
    rapidapi_has_more = False
    remotive_jobs: list[dict] | None = None
    arbeitnow_pages: list[list[dict] | None] = []

    async with httpx.AsyncClient(timeout=15.0) as client:
        if api_key:
            rapidapi_jobs = await _request_provider_jobs(
                client,
                "RapidAPI",
                f"https://{rapidapi_host}/searchJobs",
                {
                    "query": provider_query,
                    "page": page,
                    "num_pages": num_pages,
                    "limit": limit,
                    **({"location": normalized_location} if normalized_location else {}),
                },
                headers={
                    "X-RapidAPI-Key": api_key,
                    "X-RapidAPI-Host": rapidapi_host,
                },
            )
            if rapidapi_jobs is not None:
                rapidapi_has_more = len(rapidapi_jobs) >= batch_size
                active_rapidapi_jobs = _filter_expired_or_stale_jobs(
                    rapidapi_jobs,
                    now,
                )
                fresh_jobs = _persist_fresh_live_jobs(
                    db,
                    active_rapidapi_jobs,
                    batch_size,
                    provider="jsearch",
                )
                if fresh_jobs:
                    return LiveJobsResponse(
                        source="rapidapi",
                        jobs=fresh_jobs,
                        page=page,
                        num_pages=num_pages,
                        has_more=rapidapi_has_more,
                    )
        else:
            logger.warning(
                "RAPIDAPI_KEY is missing; trying Remotive and Arbeitnow."
            )

        remotive_task = _request_provider_jobs(
            client,
            "Remotive",
            REMOTIVE_API_URL,
            {"search": provider_query},
        )
        arbeitnow_tasks = [
            _request_provider_jobs(
                client,
                "Arbeitnow",
                ARBEITNOW_API_URL,
                {"page": page + page_offset},
            )
            for page_offset in range(num_pages)
        ]
        secondary_results = await asyncio.gather(remotive_task, *arbeitnow_tasks)

    remotive_jobs = secondary_results[0]
    arbeitnow_pages = secondary_results[1:]
    remotive_succeeded = remotive_jobs is not None
    arbeitnow_succeeded = any(jobs is not None for jobs in arbeitnow_pages)
    if not (rapidapi_jobs is not None or remotive_succeeded or arbeitnow_succeeded):
        fallback_jobs = _database_jobs(
            db, normalized_query, normalized_location, page, limit, num_pages
        )
        return LiveJobsResponse(
            source="fallback",
            jobs=[LiveJobItem.model_validate(job) for job in fallback_jobs],
            page=page,
            num_pages=num_pages,
            has_more=len(fallback_jobs) >= batch_size,
        )

    fresh_jobs = []
    fresh_sources = []
    remotive_has_more = False
    if remotive_jobs is not None:
        active_remotive_jobs = _filter_expired_or_stale_jobs(remotive_jobs, now)
        matching_remotive_jobs = _filter_public_provider_jobs(
            active_remotive_jobs,
            provider_query,
            normalized_location,
            match_query=False,
        )
        remotive_start = (page - 1) * batch_size
        remotive_page = matching_remotive_jobs[
            remotive_start:remotive_start + batch_size
        ]
        remotive_has_more = len(matching_remotive_jobs) > remotive_start + batch_size
        remotive_fresh = _persist_fresh_live_jobs(
            db,
            remotive_page,
            batch_size,
            provider="remotive",
        )
        if remotive_fresh:
            fresh_jobs.extend(remotive_fresh)
            fresh_sources.append("remotive")

    for arbeitnow_page in arbeitnow_pages:
        if arbeitnow_page is None or len(fresh_jobs) >= batch_size:
            continue
        active_arbeitnow_jobs = _filter_expired_or_stale_jobs(
            arbeitnow_page,
            now,
        )
        matching_arbeitnow_jobs = _filter_public_provider_jobs(
            active_arbeitnow_jobs,
            provider_query,
            normalized_location,
            match_query=True,
        )
        remaining = batch_size - len(fresh_jobs)
        arbeitnow_fresh = _persist_fresh_live_jobs(
            db,
            matching_arbeitnow_jobs[:remaining],
            remaining,
            provider="arbeitnow",
        )
        if arbeitnow_fresh:
            fresh_jobs.extend(arbeitnow_fresh)
            if "arbeitnow" not in fresh_sources:
                fresh_sources.append("arbeitnow")

    available_sources = []
    if remotive_succeeded:
        available_sources.append("remotive")
    if arbeitnow_succeeded:
        available_sources.append("arbeitnow")
    response_sources = fresh_sources or available_sources
    if not response_sources and rapidapi_jobs is not None:
        response_sources = ["rapidapi"]

    arbeitnow_has_more = bool(arbeitnow_pages and arbeitnow_pages[-1])
    return LiveJobsResponse(
        source="+".join(response_sources),
        jobs=fresh_jobs,
        page=page,
        num_pages=num_pages,
        has_more=(
            rapidapi_has_more
            or remotive_has_more
            or arbeitnow_has_more
        ),
    )


@router.get(
    "/live/standalone",
    response_model=StandaloneLiveJobsResponse,
    dependencies=[Depends(get_current_user)],
)
async def get_standalone_live_jobs(
    query: str | None = Query(default=None, max_length=200),
    location: str | None = Query(default=None, max_length=150),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    force_refresh: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StandaloneLiveJobsResponse:
    normalized_query = query.strip() if query and query.strip() else ""
    normalized_location = location.strip() if location and location.strip() else None
    provider_query = normalized_query or "software engineer"
    resume = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.uploaded_at.desc(), Resume.id.desc())
        .first()
    )
    resume_data = (
        resume.parsed_data
        if resume is not None and isinstance(resume.parsed_data, dict)
        else {}
    )

    rapidapi_key = os.getenv("RAPIDAPI_KEY", "").strip()
    rapidapi_host = os.getenv("RAPIDAPI_HOST", DEFAULT_RAPIDAPI_HOST).strip()
    rapidapi_host = rapidapi_host or DEFAULT_RAPIDAPI_HOST
    now = datetime.now(timezone.utc)
    cache_key = _live_jobs_cache_key(
        normalized_query,
        normalized_location,
        page,
        limit,
        bool(rapidapi_key),
        rapidapi_host,
    )
    cached = None if force_refresh else _get_cached_live_jobs(cache_key)
    if cached is None:
        async with httpx.AsyncClient(timeout=15.0) as client:
            board_specs = [
                ("greenhouse_india", slug, company)
                for slug, company in INDIAN_GREENHOUSE_BOARDS
            ] + [
                ("lever_india", slug, company)
                for slug, company in INDIAN_LEVER_BOARDS
            ]
            board_tasks = [
                _request_indian_company_board_jobs(
                    client,
                    provider,
                    slug,
                    company,
                )
                for provider, slug, company in board_specs
            ]
            rapidapi_jobs = None
            if rapidapi_key:
                rapidapi_task = _request_provider_jobs(
                    client,
                    "RapidAPI",
                    f"https://{rapidapi_host}/searchJobs",
                    {
                        "query": provider_query,
                        "page": page,
                        "num_pages": 1,
                        "limit": limit,
                        **({"location": normalized_location} if normalized_location else {}),
                    },
                    headers={
                        "X-RapidAPI-Key": rapidapi_key,
                        "X-RapidAPI-Host": rapidapi_host,
                    },
                )
                results = await asyncio.gather(rapidapi_task, *board_tasks)
                rapidapi_jobs = results[0]
                board_results = results[1:]
            else:
                board_results = await asyncio.gather(*board_tasks)

            company_board_jobs = []
            for board_spec, board_jobs in zip(board_specs, board_results):
                if board_jobs is None:
                    continue
                provider = board_spec[0]
                matching_board_jobs = _standalone_matching_raw_jobs(
                    _filter_expired_or_stale_jobs(board_jobs, now),
                    normalized_query,
                    normalized_location,
                )
                company_board_jobs.extend(
                    (provider, raw_job)
                    for raw_job in matching_board_jobs
                )
            company_board_jobs = _dedupe_standalone_jobs(company_board_jobs)
            company_board_jobs.sort(
                key=lambda candidate: _india_location_for_job(candidate[1]) is None
            )

            start = (page - 1) * limit
            company_board_page = company_board_jobs[start:start + limit]
            remaining_slots = limit - len(company_board_page)
            provider_jobs: list[tuple[str, dict]] = []
            provider_has_more = False
            remotive_jobs = None
            arbeitnow_jobs = None

            rapidapi_matches = []
            if rapidapi_jobs:
                rapidapi_matches = _standalone_matching_raw_jobs(
                    _filter_expired_or_stale_jobs(rapidapi_jobs, now),
                    normalized_query,
                    normalized_location,
                )
            if rapidapi_matches:
                provider_jobs = [
                    ("rapidapi", raw_job)
                    for raw_job in rapidapi_matches
                ]
                provider_has_more = len(rapidapi_jobs) >= limit
            else:
                remotive_task = _request_provider_jobs(
                    client,
                    "Remotive",
                    REMOTIVE_API_URL,
                    {"search": provider_query},
                )
                arbeitnow_task = _request_provider_jobs(
                    client,
                    "Arbeitnow",
                    ARBEITNOW_API_URL,
                    {"page": page},
                )
                remotive_jobs, arbeitnow_jobs = await asyncio.gather(
                    remotive_task,
                    arbeitnow_task,
                )

                remotive_matches = _standalone_matching_raw_jobs(
                    _filter_expired_or_stale_jobs(remotive_jobs or [], now),
                    normalized_query,
                    normalized_location,
                )
                arbeitnow_matches = _standalone_matching_raw_jobs(
                    _filter_expired_or_stale_jobs(arbeitnow_jobs or [], now),
                    normalized_query,
                    normalized_location,
                )
                remaining_start = max(0, start - len(company_board_jobs))
                remotive_page = remotive_matches[
                    remaining_start:remaining_start + remaining_slots
                ]
                provider_jobs = [
                    ("remotive", raw_job)
                    for raw_job in remotive_page
                ]
                for raw_job in arbeitnow_matches:
                    if len(provider_jobs) >= remaining_slots:
                        break
                    provider_jobs.append(("arbeitnow", raw_job))
                provider_has_more = bool(
                    len(remotive_matches) > remaining_start + len(remotive_page)
                    or (arbeitnow_jobs and arbeitnow_matches)
                )

            raw_jobs = _dedupe_standalone_jobs(
                [*company_board_page, *provider_jobs],
                limit,
            )
            source_order = (
                "greenhouse_india",
                "lever_india",
                "rapidapi",
                "remotive",
                "arbeitnow",
            )
            included_providers = {candidate[0] for candidate in raw_jobs}
            source = "+".join(
                provider for provider in source_order
                if provider in included_providers
            )
            if not source:
                available_sources = [
                    spec[0]
                    for spec, result in zip(board_specs, board_results)
                    if result is not None
                ]
                source_parts = available_sources
                if rapidapi_jobs is not None:
                    source_parts.append("rapidapi")
                if remotive_jobs is not None:
                    source_parts.append("remotive")
                if arbeitnow_jobs is not None:
                    source_parts.append("arbeitnow")
                source = "+".join(dict.fromkeys(source_parts)) or "unavailable"

            has_more = bool(
                len(company_board_jobs) > start + len(company_board_page)
                or provider_has_more
            )
            if not raw_jobs:
                has_more = False
        _cache_live_jobs(cache_key, source, raw_jobs, has_more)
    else:
        source, raw_jobs, has_more = cached

    jobs = _score_cached_live_jobs(raw_jobs, resume_data, now, limit)
    if not jobs:
        has_more = False

    return StandaloneLiveJobsResponse(
        source=source,
        jobs=jobs,
        page=page,
        limit=limit,
        has_more=has_more,
    )


# API 3: Add a skill to a job
@router.post("/{job_id}/skills")
def add_job_skill(
    job_id: int,
    skill_data: JobSkillCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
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

    if skill not in job.required_skills:
        job.required_skills.append(skill)

    db.commit()

    return {
        "message": "Skill added successfully",
        "job_id": job.id,
        "skill": skill.name
    }


# API 4: Get all skills for a job
@router.get("/{job_id}/skills", response_model=list[SkillResponse])
def get_job_skills(
    job_id: int,
    db: Session = Depends(get_db)
):
    job = db.query(Job).filter(Job.id == job_id).first()

    if not job:
        raise HTTPException(
            status_code=404,
            detail="Job not found"
        )

    return job.required_skills
