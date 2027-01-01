"""Cache policy and invalidation for CMS content: pages, FAQs, blog and public settings."""

from app.core.response_cache import Policy, response_cache
from app.modules.seo.service import invalidate_sitemap_cache

CONTENT_NAMESPACE = "content"
CONTENT = Policy(CONTENT_NAMESPACE, fresh=600, stale=3600)


async def invalidate_content_cache() -> None:
    """Call after committing any change to pages, FAQs, blog posts, blog categories or settings."""
    await response_cache.invalidate(CONTENT_NAMESPACE)
    await invalidate_sitemap_cache()
