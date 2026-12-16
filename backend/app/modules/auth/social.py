"""Social login: verify a Google ID token / Facebook access token, then find-or-create the customer.

Token verification is exposed through the `get_social_verifier` dependency so tests can override it
(no network access in tests).
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

import httpx
import structlog
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, Conflict, Unauthorized
from app.modules.auth.schemas import TokenPair
from app.modules.auth.service import issue_tokens
from app.modules.users.models import User, UserIdentity

log = structlog.get_logger()

Provider = Literal["google", "facebook"]
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
FACEBOOK_GRAPH_URL = "https://graph.facebook.com"
HTTP_TIMEOUT_SECONDS = 10


class SocialLoginDisabled(AppError):
    status_code = 503
    code = "SOCIAL_LOGIN_DISABLED"


@dataclass(frozen=True)
class SocialProfile:
    provider: str
    subject: str
    email: str | None
    full_name: str | None
    email_verified: bool = False  # provider asserts the email is verified (never true for Facebook)


SocialVerifier = Callable[[str, str], Awaitable[SocialProfile]]


def _invalid(provider: str) -> Unauthorized:
    return Unauthorized(
        f"Could not verify your {provider.title()} sign-in. Please try again.", code="SOCIAL_TOKEN_INVALID"
    )


def ensure_configured(provider: str) -> None:
    s = get_settings()
    configured = {
        "google": bool(s.google_client_id),
        "facebook": bool(s.facebook_app_id and s.facebook_app_secret),
    }
    if not configured.get(provider):
        raise SocialLoginDisabled(f"{provider.title()} login is not available right now.")


async def _get_json(http: httpx.AsyncClient, url: str, params: dict[str, str]) -> dict[str, Any]:
    try:
        resp = await http.get(url, params=params, timeout=HTTP_TIMEOUT_SECONDS)
        payload = resp.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("social_verify_http_error", url=url, error=type(exc).__name__)
        return {}
    return payload if resp.status_code == 200 and isinstance(payload, dict) else {}


async def verify_google(token: str, http: httpx.AsyncClient) -> SocialProfile:
    info = await _get_json(http, GOOGLE_TOKENINFO_URL, {"id_token": token})
    is_ours = info.get("aud") == get_settings().google_client_id
    is_verified = str(info.get("email_verified", "")).lower() == "true"
    if not (is_ours and is_verified and info.get("sub")):
        raise _invalid("google")
    return SocialProfile(
        provider="google",
        subject=str(info["sub"]),
        email=info.get("email"),
        full_name=info.get("name"),
        email_verified=True,  # verify_google rejects tokens whose email_verified is not true
    )


async def verify_facebook(token: str, http: httpx.AsyncClient) -> SocialProfile:
    s = get_settings()
    app_token = f"{s.facebook_app_id}|{s.facebook_app_secret}"
    debug_params = {"input_token": token, "access_token": app_token}
    debug = (await _get_json(http, f"{FACEBOOK_GRAPH_URL}/debug_token", debug_params)).get("data") or {}
    is_ours = str(debug.get("app_id")) == s.facebook_app_id
    if not (debug.get("is_valid") and is_ours and debug.get("user_id")):
        raise _invalid("facebook")
    me_params = {"fields": "id,name,email", "access_token": token}
    me = await _get_json(http, f"{FACEBOOK_GRAPH_URL}/me", me_params)
    if str(me.get("id")) != str(debug["user_id"]):
        raise _invalid("facebook")
    return SocialProfile(
        provider="facebook", subject=str(me["id"]), email=me.get("email"), full_name=me.get("name")
    )


async def verify_social_token(provider: str, token: str) -> SocialProfile:
    verifier = verify_google if provider == "google" else verify_facebook
    async with httpx.AsyncClient() as http:
        return await verifier(token, http)


def get_social_verifier() -> SocialVerifier:
    """FastAPI dependency; override in tests to avoid network calls."""
    return verify_social_token


async def _find_user(db: AsyncSession, profile: SocialProfile) -> tuple[User | None, bool]:
    """Return (user, already_linked): linked identity first, then a matching email."""
    linked = (
        await db.execute(
            select(User)
            .join(UserIdentity, UserIdentity.user_id == User.id)
            .where(
                UserIdentity.provider == profile.provider, UserIdentity.provider_user_id == profile.subject
            )
        )
    ).scalar_one_or_none()
    if linked is not None:
        return linked, True
    if not profile.email:
        return None, False
    by_email = (await db.execute(select(User).where(User.email == profile.email))).scalar_one_or_none()
    return by_email, False


def _unverified_account_conflict() -> Conflict:
    return Conflict(
        "An account with this email exists. Sign in with your password or phone code, "
        "then connect from your account.",
        code="SOCIAL_EMAIL_UNVERIFIED_ACCOUNT",
    )


def _assert_can_sign_in(user: User) -> None:
    if user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    if user.kind != "customer":  # staff must use the password-protected admin login
        raise Unauthorized("Social login is only available for customer accounts", code="SOCIAL_NOT_ALLOWED")


def _can_link_by_email(user: User, profile: SocialProfile) -> bool:
    """Only a provider-verified email may be matched, and only to an account whose email was verified too."""
    return profile.provider == "google" and profile.email_verified and user.email_verified_at is not None


def _identity_for(user: User, profile: SocialProfile) -> UserIdentity:
    return UserIdentity(
        user_id=user.id, provider=profile.provider, provider_user_id=profile.subject, email=profile.email
    )


async def _resolve_user(db: AsyncSession, profile: SocialProfile) -> User:
    """Find or create the user for this profile, linking the identity. May raise IntegrityError."""
    user, is_linked = await _find_user(db, profile)
    if user is None:
        verified_at = datetime.now(UTC) if profile.email_verified and profile.email else None
        user = User(
            kind="customer", full_name=profile.full_name, email=profile.email, email_verified_at=verified_at
        )
        db.add(user)
        await db.flush()
        db.add(_identity_for(user, profile))
        await db.flush()
        return user
    _assert_can_sign_in(user)
    if is_linked:
        return user
    if not _can_link_by_email(user, profile):
        raise _unverified_account_conflict()
    db.add(_identity_for(user, profile))
    await db.flush()
    return user


async def _resolve_user_atomically(db: AsyncSession, profile: SocialProfile) -> User:
    """Run `_resolve_user` in a savepoint; on a concurrent-insert race retry once, then give up with 409."""
    for attempt in range(2):
        try:
            async with db.begin_nested():
                return await _resolve_user(db, profile)
        except IntegrityError:
            log.warning("social_login_race", provider=profile.provider, attempt=attempt)
    raise Conflict("Sign-in is already in progress. Please try again.", code="SOCIAL_LOGIN_CONFLICT")


async def social_login(
    db: AsyncSession, provider: str, token: str, verifier: SocialVerifier, user_agent: str | None
) -> TokenPair:
    ensure_configured(provider)
    profile = await verifier(provider, token)
    user = await _resolve_user_atomically(db, profile)
    return await issue_tokens(db, user, user_agent)
