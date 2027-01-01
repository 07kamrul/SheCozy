"""Authentication use cases: OTP, password login, token rotation."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, or_, select, update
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
from app.modules.users.models import RefreshToken, User, UserIdentity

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
    entry = {"hash": sha256(code), "id": uuid.uuid4().hex}
    await cache.set(_otp_key(phone, purpose), entry, settings.otp_ttl_seconds)
    enqueue("notifications.send_sms", phone=phone, template="otp", context={"code": code})
    return settings.otp_ttl_seconds, code if settings.otp_debug else None


def _otp_key(phone: str, purpose: str) -> str:
    return f"otp:{purpose}:{phone}"


async def _check_otp(phone: str, code: str, purpose: str) -> None:
    """Raise unless the code is right. Every call counts as an attempt; the code stays usable."""
    settings = get_settings()
    key = _otp_key(phone, purpose)
    entry = await cache.get(key)
    if not entry:
        raise AppError("Code expired. Please request a new one.", code="OTP_EXPIRED")
    # Counted before comparing, in one atomic step, so parallel guesses cannot share an attempt.
    attempts = await cache.incr(f"otp-attempts:{entry.get('id', key)}", settings.otp_ttl_seconds)
    if attempts > settings.otp_max_attempts:
        await cache.delete(key)
        raise AppError("Too many wrong attempts. Request a new code.", code="OTP_LOCKED")
    if entry["hash"] != sha256(code):
        raise AppError("Incorrect code", code="OTP_INVALID")


async def _consume_otp(phone: str, code: str, purpose: str) -> None:
    await _check_otp(phone, code, purpose)
    await cache.delete(_otp_key(phone, purpose))


async def _revoke_sessions(db: AsyncSession, user_id: int) -> None:
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


async def _confirm_phone(db: AsyncSession, user: User) -> None:
    """Record proven phone ownership. The first time, drop every login a customer had before the proof.

    Accounts from before registration needed a code may have been made by someone else on this number.
    Staff accounts are created by an admin, so their logins stay.
    """
    if user.is_phone_verified:
        return
    user.is_phone_verified = True
    if user.kind != "customer":
        return
    user.password_hash = None
    await db.execute(delete(UserIdentity).where(UserIdentity.user_id == user.id))
    await _revoke_sessions(db, user.id)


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
    await _confirm_phone(db, user)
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
    db: AsyncSession,
    full_name: str,
    phone_raw: str,
    code: str,
    email: str | None,
    password: str,
    user_agent: str | None,
) -> TokenPair:
    phone = normalize_phone(phone_raw)
    await _check_otp(phone, code, "register")
    clauses = [User.phone == phone] + ([User.email == email] if email else [])
    if (await db.execute(select(User.id).where(or_(*clauses)))).first():
        raise Conflict("An account with this phone or email already exists", code="ACCOUNT_EXISTS")
    await cache.delete(_otp_key(phone, "register"))  # only now, so a taken email can be corrected
    user = User(
        full_name=full_name,
        phone=phone,
        email=email,
        password_hash=hash_password(password),
        is_phone_verified=True,
    )
    db.add(user)
    await db.flush()
    return await issue_tokens(db, user, user_agent)


async def login(
    db: AsyncSession, identifier: str, password: str, user_agent: str | None, staff: bool = False
) -> TokenPair:
    is_email = "@" in identifier
    login_name = identifier.strip().lower() if is_email else normalize_phone(identifier)
    await enforce_limit(f"login:{login_name}", 10, 600, "Too many login attempts. Try later.")
    condition = User.email == login_name if is_email else User.phone == login_name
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
        access_token=create_access_token(
            user.id, user.kind, perms, is_phone_verified=user.is_phone_verified
        ),
        refresh_token=refresh,
        expires_in=settings.access_token_seconds,
        user=user_out(user),
    )


async def rotate_refresh(
    db: AsyncSession, token: str, user_agent: str | None, staff: bool = False
) -> TokenPair:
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
    user = await db.get(User, row.user_id)
    if user is None or user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    if staff and user.kind != "staff":
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_INVALID")
    row.revoked_at = now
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
    await _confirm_phone(db, user)
    user.password_hash = hash_password(new_password)
    await _revoke_sessions(db, user.id)
    await db.commit()
