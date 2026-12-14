"""Fixed-window rate limiting backed by the cache."""

from fastapi import Request

from app.core.cache import cache
from app.core.config import get_settings
from app.core.errors import TooManyRequests


async def enforce_limit(key: str, limit: int, window_seconds: int, message: str | None = None) -> None:
    if get_settings().env == "test" and key.startswith("ip:"):
        return
    count = await cache.incr(f"rl:{key}", window_seconds)
    if count > limit:
        raise TooManyRequests(message or "Too many requests. Please wait and try again.")


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def ip_limiter(scope: str, limit: int, window_seconds: int):
    """FastAPI dependency factory: limit requests per client IP for a route scope."""

    async def _dep(request: Request) -> None:
        await enforce_limit(f"ip:{scope}:{client_ip(request)}", limit, window_seconds)

    return _dep
