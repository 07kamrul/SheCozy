""" "N viewing now" counts people, not page loads, and forgets them after five minutes."""

import pytest

from app.core.cache import cache
from app.modules.catalog import views
from app.modules.catalog.views import MAX_SHOWN_VIEWERS, VIEWERS_TTL_SECONDS, active_viewers

PRODUCT_ID = 7


async def test_one_person_reloading_is_counted_once() -> None:
    counts = [await active_viewers(PRODUCT_ID, "visitor-a") for _ in range(5)]

    assert counts == [1, 1, 1, 1, 1]


async def test_different_visitors_are_counted_separately_per_product() -> None:
    await active_viewers(PRODUCT_ID, "visitor-a")

    assert await active_viewers(PRODUCT_ID, "visitor-b") == 2
    assert await active_viewers(PRODUCT_ID + 1, "visitor-b") == 1


async def test_visitors_are_forgotten_even_while_the_product_stays_busy(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = 1_000_000.0
    monkeypatch.setattr(views, "_now", lambda: now)
    await active_viewers(PRODUCT_ID, "early")

    now += VIEWERS_TTL_SECONDS - 1
    assert await active_viewers(PRODUCT_ID, "later") == 2
    now += 2

    assert await active_viewers(PRODUCT_ID, "later") == 1, "the first visitor left over five minutes ago"


async def test_shown_and_stored_numbers_are_capped() -> None:
    for i in range(MAX_SHOWN_VIEWERS + 5):
        shown = await active_viewers(PRODUCT_ID, f"visitor-{i}")

    assert shown == MAX_SHOWN_VIEWERS
    assert len(await cache.get(f"product:viewers:{PRODUCT_ID}")) == MAX_SHOWN_VIEWERS


async def test_counter_left_by_the_previous_version_is_replaced() -> None:
    await cache.set(f"product:viewers:{PRODUCT_ID}", 42, VIEWERS_TTL_SECONDS)

    assert await active_viewers(PRODUCT_ID, "visitor-a") == 1


async def test_cache_outage_shows_only_the_current_visitor(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _down(_key: str) -> None:
        raise ConnectionError("cache is down")

    monkeypatch.setattr(cache, "get", _down)

    assert await active_viewers(PRODUCT_ID, "visitor-a") == 1
