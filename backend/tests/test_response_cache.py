"""Response cache core: freshness, shared loads, background refresh, invalidation, eviction, Redis."""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import pytest

from app.core.cache import MemoryCache
from app.core.errors import NotFound
from app.core.response_cache import Loaded, Policy, ResponseCache
from app.core.tasks import drain, spawn

POLICY = Policy("things", fresh=60, stale=300)
KEY = "things:1"


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class Loader:
    """Returns 1, 2, 3… and records how often it ran."""

    def __init__(self, size: int = 10, expires_in: float | None = None) -> None:
        self.calls, self.size, self.expires_in = 0, size, expires_in
        self.error: Exception | None = None
        self.gate: asyncio.Event | None = None

    async def __call__(self) -> Loaded:
        self.calls += 1
        value = self.calls
        if self.gate:
            await self.gate.wait()
        if self.error:
            raise self.error
        return Loaded(value, self.size, self.expires_in)


@pytest.fixture
def clock() -> Clock:
    return Clock()


def make_cache(clock: Clock, shared: Any = None, max_bytes: int = 100_000) -> ResponseCache:
    return ResponseCache(max_bytes=max_bytes, shared=shared, clock=clock)


async def _get(
    cache: ResponseCache, load: Callable[[], Awaitable[Loaded]], key: str = KEY
) -> tuple[Any, str]:
    found = await cache.get(key, POLICY, load)
    return found.value, found.status


async def test_second_read_is_served_from_memory(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()

    assert await _get(cache, load) == (1, "miss")
    assert await _get(cache, load) == (1, "hit")
    assert load.calls == 1


async def test_stale_entry_is_served_while_it_refreshes_in_the_background(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    await _get(cache, load)

    clock.now += POLICY.fresh + 1

    assert await _get(cache, load) == (1, "stale")
    await drain()
    assert await _get(cache, load) == (2, "hit")
    assert load.calls == 2


async def test_entry_past_its_stale_window_is_reloaded_before_answering(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    await _get(cache, load)

    clock.now += POLICY.fresh + POLICY.stale + 1

    assert await _get(cache, load) == (2, "miss")


async def test_expires_in_cuts_off_both_fresh_and_stale_serving(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader(expires_in=5)
    await _get(cache, load)

    clock.now += 4
    assert await _get(cache, load) == (1, "hit")
    clock.now += 2
    assert await _get(cache, load) == (2, "miss")


async def test_simultaneous_misses_load_once(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()

    results = await asyncio.gather(*(_get(cache, load) for _ in range(20)))

    assert load.calls == 1
    assert {value for value, _ in results} == {1}


async def test_a_disconnected_client_does_not_cancel_the_load_for_others(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    load.gate = asyncio.Event()
    first = asyncio.create_task(_get(cache, load))
    second = asyncio.create_task(_get(cache, load))
    await asyncio.sleep(0.01)

    first.cancel()
    load.gate.set()

    assert (await second)[0] == 1
    assert load.calls == 1


async def test_invalidate_clears_only_its_namespace(clock: Clock) -> None:
    cache, load, other = make_cache(clock), Loader(), Loader()
    other_policy = Policy("others", fresh=60, stale=300)
    await _get(cache, load)
    await cache.get("others:1", other_policy, other)

    await cache.invalidate("things")

    assert await _get(cache, load) == (2, "miss")
    assert (await cache.get("others:1", other_policy, other)).status == "hit"


async def test_load_started_before_an_edit_is_not_kept(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    load.gate = asyncio.Event()
    slow_read = asyncio.create_task(_get(cache, load))
    await asyncio.sleep(0.01)

    await cache.invalidate("things")
    after_edit = asyncio.create_task(_get(cache, load))
    await asyncio.sleep(0.01)
    load.gate.set()

    assert (await slow_read)[0] == 1
    assert (await after_edit)[0] == 2, "a read after the edit must not join the older load"
    assert await _get(cache, load) == (2, "hit")


async def test_errors_reach_the_caller_and_are_not_cached(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    load.error = NotFound("gone")

    with pytest.raises(NotFound):
        await _get(cache, load)
    load.error = None

    assert await _get(cache, load) == (2, "miss")


async def test_failed_refresh_keeps_serving_the_old_copy(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    await _get(cache, load)
    clock.now += POLICY.fresh + 1
    load.error = RuntimeError("database down")

    assert await _get(cache, load) == (1, "stale")
    await drain()

    assert await _get(cache, load) == (1, "stale")


async def test_refresh_that_finds_the_item_gone_drops_it(clock: Clock) -> None:
    cache, load = make_cache(clock), Loader()
    await _get(cache, load)
    clock.now += POLICY.fresh + 1
    load.error = NotFound("gone")

    await _get(cache, load)
    await drain()

    with pytest.raises(NotFound):
        await _get(cache, load)


async def test_least_recently_used_entries_are_evicted_at_the_size_limit(clock: Clock) -> None:
    cache = make_cache(clock, max_bytes=3000)
    load = Loader(size=1000)
    await _get(cache, load, "a")
    await _get(cache, load, "b")
    await _get(cache, load, "a")

    await _get(cache, load, "c")

    assert cache.size_bytes <= 3000
    assert (await _get(cache, load, "a"))[1] == "hit"
    assert (await _get(cache, load, "b"))[1] == "miss"


async def test_zero_limit_disables_storage(clock: Clock) -> None:
    cache, load = make_cache(clock, max_bytes=0), Loader()

    await _get(cache, load)

    assert await _get(cache, load) == (2, "miss")


async def test_edit_in_one_process_reaches_another_within_a_second(clock: Clock) -> None:
    shared = MemoryCache()
    here, there, load = make_cache(clock, shared), make_cache(clock, shared), Loader()
    await _get(there, load)

    await here.invalidate("things")
    clock.now += 1.1

    assert await _get(there, load) == (2, "miss")


class BrokenStore(MemoryCache):
    async def get(self, key: str) -> Any | None:
        raise ConnectionError("redis down")

    async def set(self, key: str, value: Any, ttl: int) -> None:
        raise ConnectionError("redis down")


async def test_shared_store_outage_does_not_break_reads_or_edits(clock: Clock) -> None:
    cache, load = make_cache(clock, BrokenStore()), Loader()

    assert await _get(cache, load) == (1, "miss")
    assert await _get(cache, load) == (1, "hit")
    await cache.invalidate("things")
    assert await _get(cache, load) == (2, "miss")


class HangingStore(MemoryCache):
    async def get(self, key: str) -> Any | None:
        await asyncio.sleep(30)

    async def set(self, key: str, value: Any, ttl: int) -> None:
        await asyncio.sleep(30)


async def test_unresponsive_shared_store_delays_a_request_only_briefly(clock: Clock) -> None:
    cache, load = make_cache(clock, HangingStore()), Loader()

    async with asyncio.timeout(2):
        assert await _get(cache, load) == (1, "miss")
        await cache.invalidate("things")
        assert await _get(cache, load) == (2, "miss")


class FlakyStore(MemoryCache):
    is_down = False

    async def set(self, key: str, value: Any, ttl: int) -> None:
        if self.is_down:
            raise ConnectionError("redis down")
        await super().set(key, value, ttl)


async def test_edit_made_during_an_outage_reaches_other_processes_afterwards(clock: Clock) -> None:
    shared = FlakyStore()
    here, there, load = make_cache(clock, shared), make_cache(clock, shared), Loader()
    await _get(there, load)
    shared.is_down = True
    await here.invalidate("things")
    shared.is_down = False

    clock.now += 1.1
    await _get(here, Loader())
    clock.now += 1.1

    assert await _get(there, load) == (2, "miss")


async def test_drain_finishes_when_a_task_is_done_but_not_yet_removed() -> None:
    async def noop() -> None:
        return None

    task = spawn(noop())
    await asyncio.sleep(0)

    await drain()  # used to spin forever here

    assert task.done()
