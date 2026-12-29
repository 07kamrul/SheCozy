"""Product view counts and "people viewing now", kept out of the cached product payload."""

import asyncio
from collections import Counter

import structlog
from sqlalchemy import update

from app.core.cache import cache
from app.core.db import SessionFactory
from app.core.response_cache import SHARED_STORE_TIMEOUT_SECONDS
from app.core.tasks import spawn
from app.modules.catalog.models import Product

log = structlog.get_logger()

VIEWERS_TTL_SECONDS = 300
MAX_SHOWN_VIEWERS = 99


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
        total = max(self._totals.get(product_id, 0), saved_count) + 1
        self._totals[product_id] = total
        self._unsaved[product_id] += 1
        if not self._is_saving:
            self._is_saving = True
            spawn(self._save())
        return total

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


async def active_viewers(product_id: int) -> int:
    """Approximate number of people who opened this product in the last few minutes."""
    key = f"product:viewers:{product_id}"
    try:
        async with asyncio.timeout(SHARED_STORE_TIMEOUT_SECONDS):
            current = await cache.get(key)
            viewers = min(MAX_SHOWN_VIEWERS, (current if isinstance(current, int) else 0) + 1)
            await cache.set(key, viewers, VIEWERS_TTL_SECONDS)
    except Exception as exc:
        log.warning("active_viewers_unavailable", error=repr(exc))
        return 1
    return viewers


view_counter = ViewCounter()
