"""Cache policies and invalidation for catalog, pricing and home page responses."""

import asyncio
from datetime import UTC, datetime

import structlog
from sqlalchemy import func, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.core.response_cache import Policy, response_cache
from app.modules.promotions.models import Banner, Campaign
from app.modules.seo.service import invalidate_sitemap_cache

log = structlog.get_logger()

CATALOG_NAMESPACE = "catalog"
SEARCH_CACHE_PREFIX = "search:"
SEARCH_CLEAR_TIMEOUT_SECONDS = 1.0

# Carries prices and stock, so never shown more than 5 minutes old (fresh + stale). Display only: cart,
# checkout and stock reservation always read the database.
PRICED = Policy(CATALOG_NAMESPACE, fresh=60, stale=240)
# Categories, brands: change only through admin edits, which invalidate.
TAXONOMY = Policy(CATALOG_NAMESPACE, fresh=600, stale=3600)


async def invalidate_catalog_cache() -> None:
    """Call after committing a change to products, taxonomy, campaigns, banners, home sections or restocks.

    Sales don't call it: under load that would keep emptying the cache, and stock is display-only here.
    """
    await response_cache.invalidate(CATALOG_NAMESPACE)
    await invalidate_sitemap_cache()
    try:
        async with asyncio.timeout(SEARCH_CLEAR_TIMEOUT_SECONDS):
            await cache.delete_prefix(SEARCH_CACHE_PREFIX)
    except Exception as exc:
        # The edit is already committed; suggestions expire by themselves within a minute.
        log.warning("search_cache_clear_failed", error=repr(exc))


async def seconds_until_schedule_change(db: AsyncSession) -> float | None:
    """Time until the next campaign or banner starts or ends, so cached prices never outlive a deal."""
    now = datetime.now(UTC)
    times = union_all(*(
        select(column.label("at")).where(model.is_active.is_(True), column > now)
        for model in (Campaign, Banner)
        for column in (model.starts_at, model.ends_at)
    )).subquery()
    upcoming = (await db.execute(select(func.min(times.c.at)))).scalar_one_or_none()
    return (upcoming - now).total_seconds() if upcoming else None
