"""Password hashing, JWT access tokens, opaque refresh tokens, OTP codes and phone normalization."""

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings
from app.core.errors import AppError, Unauthorized

_hasher = PasswordHasher()
_BD_PHONE = re.compile(r"^(?:\+?88)?(01[3-9][0-9]{8})$")  # not \d, which accepts Bengali digits too
JWT_ISSUER = "shecozy-api"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def normalize_phone(raw: str) -> str:
    """Normalize a Bangladeshi mobile number to E.164 (+8801XXXXXXXXX)."""
    cleaned = re.sub(r"[\s\-()]", "", raw or "")
    match = _BD_PHONE.match(cleaned)
    if not match:
        raise AppError("Enter a valid Bangladeshi mobile number (e.g. 017XXXXXXXX)", code="INVALID_PHONE")
    return f"+88{match.group(1)}"


def mask_phone(phone: str) -> str:
    digits = phone.removeprefix("+88")
    return f"{digits[:3]}******{digits[-2:]}" if len(digits) >= 5 else "***"


def create_access_token(
    user_id: int, kind: str, permissions: list[str] | None = None, *, is_phone_verified: bool
) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "kind": kind,
        "aud": "staff" if kind == "staff" else "customer",
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + timedelta(seconds=settings.access_token_seconds),
        "phv": is_phone_verified,
    }
    if permissions is not None:
        payload["perms"] = permissions
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            audience=["staff", "customer"],
            issuer=JWT_ISSUER,
        )
    except jwt.ExpiredSignatureError as exc:
        raise Unauthorized("Session expired", code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise Unauthorized("Invalid token", code="TOKEN_INVALID") from exc


def new_opaque_token() -> str:
    return secrets.token_urlsafe(48)


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def new_otp_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"
