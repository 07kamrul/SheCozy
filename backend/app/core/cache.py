"""Key-value cache with TTL. Uses Redis when configured, else an in-process store (dev/test)."""

import json
import time
from typing import Any, Protocol

from app.core.config import get_settings


class Cache(Protocol):
    async def get(self, key: str) -> Any | None: ...
    async def set(self, key: str, value: Any, ttl: int) -> None: ...
    async def delete(self, key: str) -> None: ...
    async def incr(self, key: str, ttl: int) -> int: ...
    async def delete_prefix(self, prefix: str) -> None: ...


class MemoryCache:
    def __init__(self) -> None:
        self._store: dict[str, tuple[float, Any]] = {}

    def _alive(self, key: str) -> tuple[float, Any] | None:
        item = self._store.get(key)
        if item and item[0] < time.monotonic():
            self._store.pop(key, None)
            return None
        return item

    async def get(self, key: str) -> Any | None:
        item = self._alive(key)
        return item[1] if item else None

    async def set(self, key: str, value: Any, ttl: int) -> None:
        self._store[key] = (time.monotonic() + ttl, value)

    async def delete(self, key: str) -> None:
        self._store.pop(key, None)

    async def incr(self, key: str, ttl: int) -> int:
        item = self._alive(key)
        count = (item[1] if item else 0) + 1
        expires = item[0] if item else time.monotonic() + ttl
        self._store[key] = (expires, count)
        return count

    async def delete_prefix(self, prefix: str) -> None:
        for key in [k for k in self._store if k.startswith(prefix)]:
            self._store.pop(key, None)

    def clear(self) -> None:
        self._store.clear()


class RedisCache:
    def __init__(self, url: str) -> None:
        from redis.asyncio import from_url

        self._redis = from_url(url, decode_responses=True)

    async def get(self, key: str) -> Any | None:
        raw = await self._redis.get(key)
        return json.loads(raw) if raw is not None else None

    async def set(self, key: str, value: Any, ttl: int) -> None:
        await self._redis.set(key, json.dumps(value, default=str), ex=ttl)

    async def delete(self, key: str) -> None:
        await self._redis.delete(key)

    async def incr(self, key: str, ttl: int) -> int:
        async with self._redis.pipeline() as pipe:
            pipe.incr(key)
            pipe.expire(key, ttl, nx=True)
            count, _ = await pipe.execute()
        return int(count)

    async def delete_prefix(self, prefix: str) -> None:
        async for key in self._redis.scan_iter(match=f"{prefix}*"):
            await self._redis.delete(key)


_settings = get_settings()
cache: Cache = RedisCache(_settings.redis_url) if _settings.redis_url else MemoryCache()
