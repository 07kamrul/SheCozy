"""In-process cache for public storefront reads.

Separate from app.core.cache on purpose: that store holds OTPs and rate limits, which must never be
evicted to make room for product pages. Properties that callers rely on:

- fresh entries are served directly; stale ones are served while one background load replaces them
- simultaneous misses for the same key share a single load
- invalidate() clears a namespace, and a load that began before it can never be stored afterwards
- with Redis configured, other processes notice an invalidation within GENERATION_POLL_SECONDS
"""

import asyncio
import time
import uuid
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal

import structlog

from app.core.cache import Cache, MemoryCache, cache
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.tasks import spawn

log = structlog.get_logger()

GENERATION_POLL_SECONDS = 1.0
GENERATION_TTL_SECONDS = 86_400  # far longer than any entry can live, so losing the key is harmless
SHARED_STORE_TIMEOUT_SECONDS = 0.25  # an unresponsive Redis may slow a request only this much
ENTRY_OVERHEAD_BYTES = 300
BYTES_PER_MB = 1024 * 1024
PARSED_JSON_SIZE_FACTOR = 5  # Python dicts take several times the memory of the JSON they came from


@dataclass(frozen=True)
class Policy:
    namespace: str
    fresh: float  # seconds served without a reload
    stale: float  # further seconds the old copy may be served while a reload runs


@dataclass(frozen=True)
class Loaded:
    value: Any  # shared between requests: treat as read-only
    size: int
    expires_in: float | None = None  # hard limit, e.g. seconds until a flash deal starts or ends


@dataclass(frozen=True)
class Found:
    value: Any
    status: Literal["hit", "stale", "miss"]


@dataclass(frozen=True)
class _Entry:
    value: Any
    size: int
    epoch: int
    fresh_until: float
    stale_until: float


Loader = Callable[[], Awaitable[Loaded]]


class ResponseCache:
    def __init__(self, max_bytes: int, shared: Cache | None = None,
                 clock: Callable[[], float] = time.monotonic) -> None:
        self._max_bytes = max_bytes
        self._shared = shared
        self._clock = clock
        self._entries: OrderedDict[str, _Entry] = OrderedDict()
        self._flights: dict[tuple[str, int], asyncio.Task[Any]] = {}
        self._epochs: dict[str, int] = {}
        self._tokens: dict[str, Any] = {}  # last generation token seen in the shared store
        self._next_poll: dict[str, float] = {}
        self._unpublished: set[str] = set()  # invalidated here, but the shared store was unreachable
        self.size_bytes = 0

    async def get(self, key: str, policy: Policy, load: Loader) -> Found:
        epoch = await self._epoch(policy.namespace)
        entry = self._entries.get(key)
        now = self._clock()
        if entry is None or entry.epoch != epoch or now >= entry.stale_until:
            # shield: one client disconnecting must not cancel the load others are waiting for
            return Found(await asyncio.shield(self._flight(key, epoch, policy, load)), "miss")
        self._entries.move_to_end(key)
        if now < entry.fresh_until:
            return Found(entry.value, "hit")
        self._flight(key, epoch, policy, load)
        return Found(entry.value, "stale")

    async def invalidate(self, namespace: str) -> None:
        """Call after committing. Never raises: a cache problem must not fail an admin's save."""
        self._bump(namespace)
        if self._shared is not None:
            await self._publish(self._shared, namespace)

    def clear(self) -> None:
        for namespace in self._epochs:
            self._bump(namespace)
        self._entries.clear()
        self._tokens.clear()
        self._next_poll.clear()
        self._unpublished.clear()
        self.size_bytes = 0

    # --- generations ---
    def _bump(self, namespace: str) -> None:
        self._epochs[namespace] = self._epochs.get(namespace, 0) + 1

    async def _epoch(self, namespace: str) -> int:
        now = self._clock()
        if self._shared is not None and now >= self._next_poll.get(namespace, 0):
            self._next_poll[namespace] = now + GENERATION_POLL_SECONDS
            await self._poll(self._shared, namespace)
        return self._epochs.setdefault(namespace, 0)

    async def _publish(self, shared: Cache, namespace: str) -> None:
        """Tell other processes to drop this namespace; if that fails, the next poll tries again."""
        token = uuid.uuid4().hex
        self._tokens[namespace] = token
        self._unpublished.add(namespace)
        try:
            async with asyncio.timeout(SHARED_STORE_TIMEOUT_SECONDS):
                await shared.set(_token_key(namespace), token, GENERATION_TTL_SECONDS)
        except Exception as exc:
            log.warning("response_cache_invalidate_not_shared", namespace=namespace, error=repr(exc))
            return
        self._unpublished.discard(namespace)

    async def _poll(self, shared: Cache, namespace: str) -> None:
        if namespace in self._unpublished:
            # Our token may replace one we never saw, so drop our own copies as well.
            self._bump(namespace)
            await self._publish(shared, namespace)
            return
        known = self._tokens.get(namespace)
        try:
            async with asyncio.timeout(SHARED_STORE_TIMEOUT_SECONDS):
                token = await shared.get(_token_key(namespace))
        except Exception as exc:
            log.warning("response_cache_poll_failed", namespace=namespace, error=repr(exc))
            return
        if self._tokens.get(namespace) != known:
            return  # this process invalidated while we were reading; its token is newer
        if token != known:
            self._tokens[namespace] = token
            self._bump(namespace)

    # --- loading ---
    def _flight(self, key: str, epoch: int, policy: Policy, load: Loader) -> asyncio.Task[Any]:
        flight = self._flights.get((key, epoch))
        if flight is None:
            flight = spawn(self._load(key, epoch, policy, load))
            self._flights[key, epoch] = flight
            flight.add_done_callback(lambda done: self._landed(key, epoch, done))
        return flight

    async def _load(self, key: str, epoch: int, policy: Policy, load: Loader) -> Any:
        started = self._clock()
        loaded = await load()
        hard_limit = float("inf") if loaded.expires_in is None else started + loaded.expires_in
        fresh_until = started + policy.fresh
        if self._epochs.get(policy.namespace, 0) == epoch:
            self._store(key, _Entry(
                value=loaded.value, size=loaded.size + len(key) + ENTRY_OVERHEAD_BYTES, epoch=epoch,
                fresh_until=min(fresh_until, hard_limit),
                stale_until=min(fresh_until + policy.stale, hard_limit),
            ))
        return loaded.value

    def _landed(self, key: str, epoch: int, flight: asyncio.Task[Any]) -> None:
        self._flights.pop((key, epoch), None)
        error = None if flight.cancelled() else flight.exception()
        if error is None:
            return
        entry = self._entries.get(key)
        if entry is None or entry.epoch != epoch:
            return  # nothing cached: whoever is waiting receives the error itself
        if isinstance(error, AppError):
            self._discard(key)  # e.g. the product is gone, so stop serving the old copy
        else:
            log.warning("response_cache_refresh_failed", key=key, error=repr(error))

    # --- storage ---
    def _store(self, key: str, entry: _Entry) -> None:
        self._discard(key)
        if entry.size > self._max_bytes:
            return
        self._entries[key] = entry
        self.size_bytes += entry.size
        while self.size_bytes > self._max_bytes:
            self._discard(next(iter(self._entries)))

    def _discard(self, key: str) -> None:
        entry = self._entries.pop(key, None)
        if entry is not None:
            self.size_bytes -= entry.size


def _token_key(namespace: str) -> str:
    return f"response-cache:generation:{namespace}"


response_cache = ResponseCache(
    max_bytes=get_settings().response_cache_max_mb * BYTES_PER_MB,
    shared=None if isinstance(cache, MemoryCache) else cache,
)
