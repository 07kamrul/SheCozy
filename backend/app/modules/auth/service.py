"""Authentication use cases: OTP, password login, token rotation."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.core.config import get_settings
from app.core.errors import AppError, Conflict, Unauthorized
from app.core.rate_limit import enforce_limit
from app.core.security import (
    create_access_token,
    hash_password,
    new_opaque_token,
    new_otp_code,
    normalize_phone,
    sha256,
    verify_password,
)
from app.core.tasks import enqueue
from app.modules.auth.schemas import TokenPair, UserOut
from app.modules.users.models import RefreshToken, User

OTP_SEND_LIMIT = 3
OTP_SEND_WINDOW = 600
CHECKOUT_OTP_TTL = 900


def user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    if user.kind != "staff":
        return out.model_copy(update={"permissions": []})
    codes = user.permission_codes
    # super_admin bypasses checks server-side; expose a wildcard so clients can mirror it.
    if any(r.name == "super_admin" for r in user.roles):
        codes = ["*", *codes]
    return out.model_copy(update={"permissions": codes})


async def request_otp(phone_raw: str, purpose: str) -> tuple[int, str | None]:
    settings = get_settings()
    phone = normalize_phone(phone_raw)
    await enforce_limit(
        f"otp:{phone}", OTP_SEND_LIMIT, OTP_SEND_WINDOW, "Too many codes requested. Try later."
    )
    code = new_otp_code()
    await cache.set(f"otp:{purpose}:{phone}", {"hash": sha256(code), "attempts": 0}, settings.otp_ttl_seconds)
    enqueue("notifications.send_sms", phone=phone, template="otp", context={"code": code})
    return settings.otp_ttl_seconds, code if settings.otp_debug else None


async def _consume_otp(phone: str, code: str, purpose: str) -> None:
    settings = get_settings()
    key = f"otp:{purpose}:{phone}"
    entry = await cache.get(key)
    if not entry:
        raise AppError("Code expired. Please request a new one.", code="OTP_EXPIRED")
    if entry["attempts"] >= settings.otp_max_attempts:
        await cache.delete(key)
        raise AppError("Too many wrong attempts. Request a new code.", code="OTP_LOCKED")
    if entry["hash"] != sha256(code):
        await cache.set(key, {**entry, "attempts": entry["attempts"] + 1}, settings.otp_ttl_seconds)
        raise AppError("Incorrect code", code="OTP_INVALID")
    await cache.delete(key)


async def verify_login_otp(
    db: AsyncSession, phone_raw: str, code: str, full_name: str | None, user_agent: str | None
) -> TokenPair:
    phone = normalize_phone(phone_raw)
    await _consume_otp(phone, code, "login")
    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None:
        user = User(phone=phone, full_name=full_name, kind="customer", is_phone_verified=True)
        db.add(user)
        await db.flush()
    elif user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    user.is_phone_verified = True
    return await issue_tokens(db, user, user_agent)


async def verify_checkout_otp(phone_raw: str, code: str) -> str:
    phone = normalize_phone(phone_raw)
    await _consume_otp(phone, code, "checkout")
    token = new_opaque_token()
    await cache.set(f"checkout_otp:{token}", phone, CHECKOUT_OTP_TTL)
    return token


async def checkout_otp_phone(token: str | None) -> str | None:
    if not token:
        return None
    return await cache.get(f"checkout_otp:{token}")


async def register(
    db: AsyncSession, full_name: str, phone_raw: str, email: str | None, password: str, user_agent: str | None
) -> TokenPair:
    phone = normalize_phone(phone_raw)
    clauses = [User.phone == phone] + ([User.email == email] if email else [])
    if (await db.execute(select(User.id).where(or_(*clauses)))).first():
        raise Conflict("An account with this phone or email already exists", code="ACCOUNT_EXISTS")
    user = User(full_name=full_name, phone=phone, email=email, password_hash=hash_password(password))
    db.add(user)
    await db.flush()
    return await issue_tokens(db, user, user_agent)


async def login(
    db: AsyncSession, identifier: str, password: str, user_agent: str | None, staff: bool = False
) -> TokenPair:
    await enforce_limit(f"login:{identifier.lower()}", 10, 600, "Too many login attempts. Try later.")
    condition = User.email == identifier if "@" in identifier else User.phone == normalize_phone(identifier)
    user = (await db.execute(select(User).where(condition))).scalar_one_or_none()
    if user is None or not verify_password(password, user.password_hash):
        raise Unauthorized("Incorrect credentials", code="INVALID_CREDENTIALS")
    if user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    if staff and user.kind != "staff":
        raise Unauthorized("Incorrect credentials", code="INVALID_CREDENTIALS")
    return await issue_tokens(db, user, user_agent)


async def issue_tokens(
    db: AsyncSession, user: User, user_agent: str | None, family_id: str | None = None
) -> TokenPair:
    settings = get_settings()
    refresh = new_opaque_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=sha256(refresh),
            family_id=family_id or str(uuid.uuid4()),
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
            user_agent=(user_agent or "")[:255],
        )
    )
    user.last_login_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(user)
    perms = user.permission_codes if user.kind == "staff" else None
    return TokenPair(
        access_token=create_access_token(user.id, user.kind, perms),
        refresh_token=refresh,
        expires_in=settings.access_token_minutes * 60,
        user=user_out(user),
    )


async def rotate_refresh(db: AsyncSession, token: str, user_agent: str | None) -> TokenPair:
    row = (
        await db.execute(
            select(RefreshToken).where(RefreshToken.token_hash == sha256(token)).with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_INVALID")
    now = datetime.now(UTC)
    if row.revoked_at is not None:
        await _revoke_family(db, row.family_id)  # token reuse → assume theft
        await db.commit()
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_REUSED")
    if row.expires_at < now:
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_EXPIRED")
    row.revoked_at = now
    user = await db.get(User, row.user_id)
    if user is None or user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    return await issue_tokens(db, user, user_agent, family_id=row.family_id)


async def logout(db: AsyncSession, token: str) -> None:
    row = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == sha256(token)))
    ).scalar_one_or_none()
    if row:
        await _revoke_family(db, row.family_id)
        await db.commit()


async def _revoke_family(db: AsyncSession, family_id: str) -> None:
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


async def reset_password(db: AsyncSession, phone_raw: str, code: str, new_password: str) -> None:
    phone = normalize_phone(phone_raw)
    await _consume_otp(phone, code, "reset")
    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None:
        raise AppError("No account found for this phone", code="ACCOUNT_NOT_FOUND")
    user.password_hash = hash_password(new_password)
    user.is_phone_verified = True
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    await db.commit()
