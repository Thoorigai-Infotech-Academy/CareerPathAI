import os
from pathlib import Path, PurePosixPath
from urllib.parse import parse_qs, quote, urlsplit

import httpx


UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"


def _supabase_settings() -> tuple[str, str, str] | None:
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "resume-files")
    if url and key:
        return url, key, bucket
    return None


def _object_key(key: str) -> str:
    path = PurePosixPath(key)
    if path.is_absolute() or not path.parts or any(part in {".", ".."} for part in path.parts):
        raise ValueError("Invalid storage key")
    return str(path)


def _is_production() -> bool:
    return os.getenv("VERCEL") == "1" or os.getenv("ENVIRONMENT") == "production"


def upload_object(key: str, content: bytes, content_type: str) -> str:
    safe_key = _object_key(key)
    settings = _supabase_settings()
    if settings:
        url, service_key, bucket = settings
        response = httpx.post(
            f"{url}/storage/v1/object/{quote(bucket, safe="")}/{quote(safe_key, safe="/")}",
            headers={
                "Authorization": f"Bearer {service_key}",
                "apikey": service_key,
                "Content-Type": content_type,
                "x-upsert": "false",
            },
            content=content,
            timeout=30.0,
        )
        response.raise_for_status()
        return safe_key

    if _is_production():
        raise RuntimeError("Supabase Storage must be configured in production")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    (UPLOAD_DIR / safe_key).write_bytes(content)
    return safe_key


def create_signed_upload_token(key: str) -> str:
    safe_key = _object_key(key)
    settings = _supabase_settings()
    if not settings:
        raise RuntimeError("Supabase Storage must be configured for signed uploads")

    url, service_key, bucket = settings
    response = httpx.post(
        f"{url}/storage/v1/object/upload/sign/{quote(bucket, safe='')}/{quote(safe_key, safe='/')}",
        headers={
            "Authorization": f"Bearer {service_key}",
            "apikey": service_key,
            "Content-Type": "application/json",
        },
        json={},
        timeout=15.0,
    )
    response.raise_for_status()
    signed_url = response.json().get("url", "")
    token = parse_qs(urlsplit(signed_url).query).get("token", [None])[0]
    if not token:
        raise RuntimeError("Supabase Storage did not return an upload token")
    return token


def download_object(key: str) -> bytes:
    settings = _supabase_settings()
    if settings:
        safe_key = _object_key(key)
        url, service_key, bucket = settings
        response = httpx.get(
            f"{url}/storage/v1/object/{quote(bucket, safe="")}/{quote(safe_key, safe="/")}",
            headers={
                "Authorization": f"Bearer {service_key}",
                "apikey": service_key,
            },
            timeout=30.0,
        )
        response.raise_for_status()
        return response.content

    if _is_production():
        raise RuntimeError("Supabase Storage must be configured in production")

    legacy_path = Path(key)
    local_path = legacy_path if legacy_path.is_absolute() else UPLOAD_DIR / _object_key(key)
    return local_path.read_bytes()


def remove_object(key: str) -> None:
    settings = _supabase_settings()
    if settings:
        safe_key = _object_key(key)
        url, service_key, bucket = settings
        response = httpx.delete(
            f"{url}/storage/v1/object/{quote(bucket, safe="")}",
            headers={
                "Authorization": f"Bearer {service_key}",
                "apikey": service_key,
                "Content-Type": "application/json",
            },
            json={"prefixes": [safe_key]},
            timeout=30.0,
        )
        response.raise_for_status()
        return

    if _is_production():
        raise RuntimeError("Supabase Storage must be configured in production")

    local_path = UPLOAD_DIR / _object_key(key)
    local_path.unlink(missing_ok=True)