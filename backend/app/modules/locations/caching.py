"""The saved lists of divisions, districts and areas, and how to clear them."""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import structlog

from app.core.cache import cache

log = structlog.get_logger()

LOCATION_CACHE_PREFIX = "loc:"
LOCATION_TTL = 3600
CLEAR_TIMEOUT_SECONDS = 1.0


async def cached_places(
    name: str, load: Callable[[], Awaitable[list[dict[str, Any]]]]
) -> list[dict[str, Any]]:
    """The list saved under this name, or the loaded one, which is then saved for an hour."""
    key = f"{LOCATION_CACHE_PREFIX}{name}"
    saved = await cache.get(key)
    if saved is not None:
        return saved
    places = await load()
    await cache.set(key, places, LOCATION_TTL)
    return places


async def invalidate_location_cache() -> None:
    """Call after committing a change to divisions, districts or areas. Never raises."""
    try:
        async with asyncio.timeout(CLEAR_TIMEOUT_SECONDS):
            await cache.delete_prefix(LOCATION_CACHE_PREFIX)
    except Exception as exc:
        # The change is committed already, and the old lists expire by themselves within the hour.
        log.warning("location_cache_clear_failed", error=repr(exc))
