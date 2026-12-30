"""Shared FastAPI dependencies: DB session, current user, permission checks."""

from collections.abc import Callable, Coroutine
from typing import Annotated, Any

from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import Forbidden, Unauthorized
from app.core.security import decode_access_token
from app.modules.users.models import User

DbSession = Annotated[AsyncSession, Depends(get_db)]
_bearer = HTTPBearer(auto_error=False)


async def get_optional_user(
    db: DbSession, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)
) -> User | None:
    if creds is None:
        return None
    payload = decode_access_token(creds.credentials)
    user = await db.get(User, int(payload["sub"]))
    if user is None or user.status != "active":
        raise Unauthorized("Account is not active", code="ACCOUNT_INACTIVE")
    if user.is_phone_verified and payload.get("phv") is not True:
        # Issued before the phone was proven, possibly to someone who registered another person's number.
        # Tokens from versions without this claim cannot tell, so they need one refresh too.
        raise Unauthorized("Session expired", code="TOKEN_EXPIRED")
    return user


async def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    if user is None:
        raise Unauthorized("Please log in to continue")
    return user


async def get_current_staff(user: User = Depends(get_current_user)) -> User:
    if user.kind != "staff":
        raise Forbidden("Staff access required")
    return user


def require_permissions(*codes: str) -> Callable[..., Coroutine[Any, Any, User]]:
    """Dependency factory: staff user must hold every listed permission (super_admin bypasses)."""

    async def _check(user: User = Depends(get_current_staff)) -> User:
        if any(r.name == "super_admin" for r in user.roles):
            return user
        missing = set(codes) - set(user.permission_codes)
        if missing:
            raise Forbidden(
                "You do not have permission for this action", details={"missing": sorted(missing)}
            )
        return user

    return _check


OptionalUser = Annotated[User | None, Depends(get_optional_user)]
CurrentUser = Annotated[User, Depends(get_current_user)]
CartToken = Annotated[str | None, Header(alias="X-Cart-Token")]
