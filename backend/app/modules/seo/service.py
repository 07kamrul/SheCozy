"""Sitemap and robots.txt builders for the public storefront."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import quote
from xml.sax.saxutils import escape

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.core.config import get_settings
from app.modules.catalog.models import Category, Product
from app.modules.content.models import BlogPost, Page
from app.modules.promotions.models import Campaign

SITEMAP_CACHE_KEY = "seo:sitemap"
SITEMAP_TTL_SECONDS = 3600
STATIC_PATHS = ("/", "/shop", "/categories", "/faq", "/blog")
DISALLOWED_PATHS = ("/account", "/checkout", "/cart", "/payment")
SAFE_PATH_CHARS = "/-_.~"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"


@dataclass(frozen=True)
class SitemapEntry:
    path: str
    lastmod: datetime | None = None


def _site_url() -> str:
    return get_settings().site_url.rstrip("/")


async def _dynamic_entries(db: AsyncSession) -> list[SitemapEntry]:
    categories = await db.execute(
        select(Category.slug).where(Category.is_active.is_(True)).order_by(Category.id)
    )
    products = await db.execute(
        select(Product.slug, Product.updated_at)
        .where(Product.status == "active", Product.deleted_at.is_(None))
        .order_by(Product.id)
    )
    collections = await db.execute(
        select(Campaign.slug).where(Campaign.is_active.is_(True)).order_by(Campaign.id)
    )
    posts = await db.execute(
        select(BlogPost.slug, BlogPost.updated_at).where(BlogPost.status == "published").order_by(BlogPost.id)
    )
    pages = await db.execute(
        select(Page.slug, Page.updated_at).where(Page.is_active.is_(True)).order_by(Page.id)
    )
    return [
        *(SitemapEntry(f"/category/{slug}") for slug in categories.scalars()),
        *(SitemapEntry(f"/product/{slug}", updated) for slug, updated in products.all()),
        *(SitemapEntry(f"/collections/{slug}") for slug in collections.scalars()),
        *(SitemapEntry(f"/blog/{slug}", updated) for slug, updated in posts.all()),
        *(SitemapEntry(f"/page/{slug}", updated) for slug, updated in pages.all()),
    ]


def _render(entries: Iterable[SitemapEntry]) -> str:
    base = _site_url()
    urls = []
    for entry in entries:
        lastmod = f"<lastmod>{entry.lastmod.date().isoformat()}</lastmod>" if entry.lastmod else ""
        urls.append(
            f"<url><loc>{escape(base + quote(entry.path, safe=SAFE_PATH_CHARS))}</loc>{lastmod}</url>"
        )
    body = "\n".join(urls)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="{SITEMAP_NS}">\n{body}\n</urlset>\n'


async def sitemap_xml(db: AsyncSession) -> str:
    cached = await cache.get(SITEMAP_CACHE_KEY)
    if cached is not None:
        return cached
    entries = [*(SitemapEntry(p) for p in STATIC_PATHS), *await _dynamic_entries(db)]
    xml = _render(entries)
    await cache.set(SITEMAP_CACHE_KEY, xml, SITEMAP_TTL_SECONDS)
    return xml


def robots_txt() -> str:
    lines = [
        "User-agent: *",
        "Allow: /",
        *(f"Disallow: {p}" for p in DISALLOWED_PATHS),
        "",
        f"Sitemap: {_site_url()}/sitemap.xml",
    ]
    return "\n".join(lines) + "\n"
