"""Sitemap and robots.txt builders for the public storefront."""

import asyncio
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from xml.sax.saxutils import escape

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.core.config import get_settings
from app.modules.catalog.models import Category, Product, ProductImage
from app.modules.content.models import BlogPost, Page
from app.modules.promotions.models import Campaign

log = structlog.get_logger()

SITEMAP_CACHE_KEY = "seo:sitemap"
SITEMAP_TTL_SECONDS = 3600
SITEMAP_CLEAR_TIMEOUT_SECONDS = 1.0
STATIC_PATHS = ("/", "/shop", "/categories", "/faq", "/blog", "/contact", "/app")
# Search pages are not listed: crawlers must be able to open them to see that they are noindex.
DISALLOWED_PATHS = (
    "/account",
    "/checkout",
    "/cart",
    "/payment",
    "/login",
    "/compare",
    "/track-order",
    "/one-click-order",
    "/notifications",
    "/order/",
)
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
IMAGE_NS = "http://www.google.com/schemas/sitemap-image/1.0"


@dataclass(frozen=True)
class SitemapEntry:
    path: str
    lastmod: datetime | None = None
    image_url: str | None = None
    image_title: str | None = None


def _site_url() -> str:
    return get_settings().site_url.rstrip("/")


def _abs_url(base: str, url: str) -> str:
    if url.startswith(("http://", "https://")):
        return url
    return base + (url if url.startswith("/") else f"/{url}")


async def _dynamic_entries(db: AsyncSession) -> list[SitemapEntry]:
    categories = await db.execute(
        select(Category.slug).where(Category.is_active.is_(True)).order_by(Category.id)
    )
    products = await db.execute(
        select(Product.id, Product.slug, Product.name_en, Product.updated_at)
        .where(Product.status == "active", Product.deleted_at.is_(None))
        .order_by(Product.id)
    )
    product_rows = products.all()
    primary_images: dict[int, str] = {}
    if product_rows:
        product_ids = [row[0] for row in product_rows]
        img_rows = await db.execute(
            select(ProductImage.product_id, ProductImage.url)
            .where(ProductImage.product_id.in_(product_ids))
            .order_by(ProductImage.product_id, ProductImage.sort_order, ProductImage.id)
        )
        for pid, url in img_rows.all():
            primary_images.setdefault(pid, url)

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
        *(
            SitemapEntry(
                f"/product/{slug}",
                updated,
                image_url=primary_images.get(pid),
                image_title=name_en,
            )
            for pid, slug, name_en, updated in product_rows
        ),
        *(SitemapEntry(f"/collections/{slug}") for slug in collections.scalars()),
        *(SitemapEntry(f"/blog/{slug}", updated) for slug, updated in posts.all()),
        *(SitemapEntry(f"/page/{slug}", updated) for slug, updated in pages.all()),
    ]


def _render(entries: Iterable[SitemapEntry]) -> str:
    base = _site_url()
    urls = []
    for entry in entries:
        lastmod = f"<lastmod>{entry.lastmod.date().isoformat()}</lastmod>" if entry.lastmod else ""
        image = ""
        if entry.image_url:
            loc = escape(_abs_url(base, entry.image_url))
            title = f"<image:title>{escape(entry.image_title)}</image:title>" if entry.image_title else ""
            image = f"<image:image><image:loc>{loc}</image:loc>{title}</image:image>"
        urls.append(f"<url><loc>{escape(base + entry.path)}</loc>{lastmod}{image}</url>")
    body = "\n".join(urls)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<urlset xmlns="{SITEMAP_NS}" xmlns:image="{IMAGE_NS}">\n'
        f"{body}\n"
        "</urlset>\n"
    )


async def invalidate_sitemap_cache() -> None:
    """Drop the cached sitemap after catalog/content mutations. Never raises."""
    try:
        async with asyncio.timeout(SITEMAP_CLEAR_TIMEOUT_SECONDS):
            await cache.delete(SITEMAP_CACHE_KEY)
    except Exception as exc:
        log.warning("sitemap_cache_clear_failed", error=repr(exc))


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
