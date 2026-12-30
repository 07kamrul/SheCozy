"""Social login: verify a Google ID token / Facebook access token, then find-or-create the customer.

Token verification is exposed through the `get_social_verifier` dependency so tests can override it
(no network access in tests).
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal

import httpx
import structlog
from sqlalchemy import select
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
        provider="google", subject=str(info["sub"]), email=info.get("email"), full_name=info.get("name")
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


async def _has_proven_email(db: AsyncSession, user: User, email: str | None) -> bool:
    """Email is never verified at registration, so only an earlier social login shows who owns it."""
    stmt = select(UserIdentity.id).where(UserIdentity.user_id == user.id, UserIdentity.email == email)
    return (await db.execute(stmt.limit(1))).first() is not None


async def social_login(
    db: AsyncSession, provider: str, token: str, verifier: SocialVerifier, user_agent: str | None
) -> TokenPair:
    ensure_configured(provider)
    profile = await verifier(provider, token)
    user, is_linked = await _find_user(db, profile)
    if user is None:
        user = User(kind="customer", full_name=profile.full_name, email=profile.email)
        db.add(user)
        await db.flush()
    elif user.status != "active":
        raise Unauthorized("This account is not active", code="ACCOUNT_INACTIVE")
    elif user.kind != "customer":  # staff must use the password-protected admin login
        raise Unauthorized("Social login is only available for customer accounts", code="SOCIAL_NOT_ALLOWED")
    elif not is_linked and not await _has_proven_email(db, user, profile.email):
        # Whoever typed this email into that account may not own it, so never join the two.
        raise Conflict(
            "An account already uses this email. Please sign in with your mobile number.",
            code="SOCIAL_EMAIL_IN_USE",
        )
    if not is_linked:
        db.add(
            UserIdentity(
                user_id=user.id,
                provider=profile.provider,
                provider_user_id=profile.subject,
                email=profile.email,
            )
        )
    return await issue_tokens(db, user, user_agent)
