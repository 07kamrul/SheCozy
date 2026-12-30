"""Product view counts and "people viewing now", kept out of the cached product payload."""

import asyncio
import hashlib
import re
import time
from collections import Counter

import structlog
from fastapi import Request
from sqlalchemy import update

from app.core.cache import cache
from app.core.db import SessionFactory
from app.core.rate_limit import client_ip
from app.core.response_cache import SHARED_STORE_TIMEOUT_SECONDS
from app.core.tasks import spawn
from app.modules.catalog.models import Product

log = structlog.get_logger()

VIEWERS_TTL_SECONDS = 300
MAX_SHOWN_VIEWERS = 99
# Cubot is a phone brand, not a bot.
CRAWLER = re.compile(r"(?<!cu)bot|crawl|spider|slurp|externalhit|^whatsapp/|lighthouse", re.IGNORECASE)


class ViewCounter:
    """Counts views in memory and saves them after the response.

    Views that arrive while a save is running are written together by the next one, so a busy product
    costs one connection and a few UPDATEs instead of one transaction per visitor.
    """

    def __init__(self) -> None:
        self._totals: dict[int, int] = {}
        self._unsaved: Counter[int] = Counter()
        self._is_saving = False

    def record(self, product_id: int, saved_count: int) -> int:
        """Count one view and return the total to show. `saved_count` may lag: it comes from the cache."""
        total = self.total(product_id, saved_count) + 1
        self._totals[product_id] = total
        self._unsaved[product_id] += 1
        if not self._is_saving:
            self._is_saving = True
            spawn(self._save())
        return total

    def total(self, product_id: int, saved_count: int) -> int:
        """The total to show without counting a view."""
        return max(self._totals.get(product_id, 0), saved_count)

    async def _save(self) -> None:
        try:
            while self._unsaved:
                batch, self._unsaved = self._unsaved, Counter()
                await _add_views(batch)
        except Exception as exc:
            log.warning("view_count_save_failed", error=repr(exc))
        finally:
            self._is_saving = False

    def clear(self) -> None:
        self._totals.clear()
        self._unsaved.clear()


async def _add_views(batch: Counter[int]) -> None:
    async with SessionFactory() as db:
        for product_id, views in sorted(batch.items()):
            # updated_at is set to itself: a view is not an edit, and the sitemap publishes updated_at.
            await db.execute(
                update(Product).where(Product.id == product_id)
                .values(view_count=Product.view_count + views, updated_at=Product.updated_at)
                .execution_options(synchronize_session=False)
            )
        await db.commit()


def _now() -> float:
    return time.time()


def is_crawler(user_agent: str) -> bool:
    """Search engines and link previews: they read product pages, but nobody is looking at them."""
    return CRAWLER.search(user_agent) is not None


def visitor_key(request: Request) -> str:
    """Anonymous id that tells visitors apart for a few minutes; the address itself is never stored."""
    seen_as = f"{client_ip(request)}|{request.headers.get('user-agent', '')}"
    return hashlib.sha256(seen_as.encode()).hexdigest()[:16]


def _still_here(stored: object, visitor: str, now: float) -> dict[str, float]:
    """This visitor plus the most recent others who came less than VIEWERS_TTL_SECONDS ago."""
    visits = stored.items() if isinstance(stored, dict) else ()
    others = sorted(
        ((seen_at, who) for who, seen_at in visits if who != visitor and now - seen_at < VIEWERS_TTL_SECONDS),
        reverse=True,
    )
    return {visitor: now, **{who: seen_at for seen_at, who in others[: MAX_SHOWN_VIEWERS - 1]}}


async def active_viewers(product_id: int, visitor: str) -> int:
    """How many different visitors opened this product in the last five minutes.

    The web server says for whom it renders a page. Visitors who share an address and a browser version count
    as one, and refreshing the page adds nothing. Someone who keeps changing the browser's name does count
    again.
    """
    key = f"product:viewers:{product_id}"
    try:
        async with asyncio.timeout(SHARED_STORE_TIMEOUT_SECONDS):
            viewers = _still_here(await cache.get(key), visitor, _now())
            await cache.set(key, viewers, VIEWERS_TTL_SECONDS)
    except Exception as exc:
        log.warning("active_viewers_unavailable", error=repr(exc))
        return 1
    return len(viewers)


view_counter = ViewCounter()


async def count_visit(request: Request, product_id: int, saved_count: int) -> dict[str, int]:
    """Count this visit and return the live numbers of the product page. Crawlers are not counted."""
    if is_crawler(request.headers.get("user-agent", "")):
        return {"view_count": view_counter.total(product_id, saved_count), "active_viewers": 1}
    return {
        "view_count": view_counter.record(product_id, saved_count),
        "active_viewers": await active_viewers(product_id, visitor_key(request)),
    }
