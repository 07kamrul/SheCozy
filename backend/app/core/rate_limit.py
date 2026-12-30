"""Fixed-window rate limiting backed by the cache."""

from ipaddress import IPv4Address, IPv6Address, ip_address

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


def _parse_ip(raw: str) -> IPv4Address | IPv6Address | None:
    try:
        ip = ip_address(raw.strip())
    except ValueError:
        return None
    return getattr(ip, "ipv4_mapped", None) or ip


def client_ip(request: Request) -> str:
    """The nearest address that is not one of our proxies.

    Each proxy appends the address it saw to X-Forwarded-For, so the header is read from the right and only
    while the sender is trusted; anything further left was written by the caller and can be forged.
    """
    peer = request.client.host if request.client else "unknown"
    ip = _parse_ip(peer)
    if ip is None:
        return peer
    trusted = get_settings().trusted_networks
    hops = ",".join(request.headers.getlist("x-forwarded-for")).split(",")
    while hops and any(ip in network for network in trusted):
        previous = _parse_ip(hops.pop())
        if previous is None:
            break
        ip = previous
    return str(ip)


def ip_limiter(scope: str, limit: int, window_seconds: int):
    """FastAPI dependency factory: limit requests per client IP for a route scope."""

    async def _dep(request: Request) -> None:
        await enforce_limit(f"ip:{scope}:{client_ip(request)}", limit, window_seconds)

    return _dep
