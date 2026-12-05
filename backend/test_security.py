from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from fastapi import HTTPException

from security import (
    TOKEN_AUDIENCE,
    TOKEN_ISSUER,
    create_access_token,
    get_current_user,
    require_owner,
)


class FakeQuery:
    def __init__(self, result):
        self.result = result

    def filter(self, *_criteria):
        return self

    def first(self):
        return self.result


class FakeSession:
    def __init__(self, result):
        self.result = result

    def query(self, _model):
        return FakeQuery(self.result)


def session_cookie(token):
    return token


def test_access_token_resolves_to_its_user(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-signing-key-with-at-least-32-bytes")
    user = SimpleNamespace(id=17, email="person@example.com")
    token = create_access_token(user.id)

    current_user = get_current_user(session_cookie(token), FakeSession(user))

    assert current_user is user


def test_missing_credentials_are_rejected():
    with pytest.raises(HTTPException) as error:
        get_current_user(None, FakeSession(None))

    assert error.value.status_code == 401


def test_expired_tokens_are_rejected(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-signing-key-with-at-least-32-bytes")
    expired_token = jwt.encode(
        {
            "sub": "17",
            "iss": TOKEN_ISSUER,
            "aud": TOKEN_AUDIENCE,
            "iat": datetime.now(timezone.utc) - timedelta(hours=2),
            "exp": datetime.now(timezone.utc) - timedelta(hours=1),
        },
        "test-signing-key-with-at-least-32-bytes",
        algorithm="HS256",
    )

    with pytest.raises(HTTPException) as error:
        get_current_user(session_cookie(expired_token), FakeSession(SimpleNamespace(id=17)))

    assert error.value.status_code == 401


def test_user_cannot_access_another_users_id():
    current_user = SimpleNamespace(id=17)

    with pytest.raises(HTTPException) as error:
        require_owner(18, current_user)

    assert error.value.status_code == 404


def test_user_can_access_their_own_id():
    require_owner(17, SimpleNamespace(id=17))
