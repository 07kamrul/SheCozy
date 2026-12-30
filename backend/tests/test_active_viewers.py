""" "N viewing now" counts people, not page loads, and forgets them after five minutes."""

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.modules.catalog import views
from app.modules.catalog.views import MAX_SHOWN_VIEWERS, VIEWERS_TTL_SECONDS, active_viewers, is_crawler
from tests.factories import make_catalog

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


@pytest.mark.parametrize(
    "agent",
    [
        "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
        "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
        "WhatsApp/2.23.20.0 A",
        "Mozilla/5.0 (compatible; Baiduspider/2.0)",
    ],
)
def test_crawlers_and_link_previews_are_recognised(agent: str) -> None:
    assert is_crawler(agent)


@pytest.mark.parametrize(
    "agent",
    [
        "",
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
        "Mozilla/5.0 (Linux; Android 11; CUBOT P40) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36",
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5) [FBAN/FBIOS;FBAV/470.0]",
    ],
)
def test_shoppers_are_not_mistaken_for_crawlers(agent: str) -> None:
    assert not is_crawler(agent)


async def test_a_crawler_adds_neither_a_view_nor_a_viewer(client: AsyncClient, db: AsyncSession) -> None:
    slug = (await make_catalog(db))["product"].slug

    async def visit(agent: str) -> tuple[int, int]:
        data = (await client.get(f"/api/v1/products/{slug}", headers={"User-Agent": agent})).json()["data"]
        return data["view_count"], data["active_viewers"]

    assert await visit("Shopper A") == (1, 1)
    assert await visit("Googlebot/2.1") == (1, 1)
    assert await visit("Shopper B") == (2, 2)
