from pathlib import Path
from types import SimpleNamespace

import pytest

from storage import (
    create_signed_upload_token,
    download_object,
    remove_object,
    upload_object,
)


def test_local_storage_round_trip(monkeypatch, tmp_path):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.setattr("storage.UPLOAD_DIR", tmp_path)

    upload_object("test-resume.pdf", b"%PDF-test", "application/pdf")

    assert download_object("test-resume.pdf") == b"%PDF-test"
    remove_object("test-resume.pdf")
    assert not (Path(tmp_path) / "test-resume.pdf").exists()


def test_storage_rejects_traversal_keys():
    with pytest.raises(ValueError):
        upload_object("../outside.pdf", b"not allowed", "application/pdf")


def test_signed_upload_token_is_extracted_from_supabase_url(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://project.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "server-only-key")

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"url": "/storage/v1/object/upload/sign/resume-files/users/1/a.pdf?token=signed-token"}

    monkeypatch.setattr("storage.httpx.post", lambda *args, **kwargs: FakeResponse())

    assert create_signed_upload_token("users/1/a.pdf") == "signed-token"
