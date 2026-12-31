"""Async scraper for brashopbd.com -> backend/data/scraped/*.json + backend/media/scraped/.

Usage:
    cd backend
    python -m scripts.scrape_brashopbd [--limit N] [--concurrency 6] [--skip-images] [--skip-content]
"""

from __future__ import annotations

import argparse
import asyncio
from pathlib import Path
from typing import Any

import httpx

from app.core.brand import STORE_NAME
from scripts.scrape_content import parse_blog_index_html, parse_faq_html
from scripts.scrape_http import fetch_text, fetch_text_with_status, post_home_section
from scripts.scrape_images import ALLOWED_IMAGE_EXTS, MEDIA_DIR, ImageStore, download_image
from scripts.scrape_listings import parse_category_page_html, parse_home_html, parse_sitemap_products
from scripts.scrape_product import parse_product_html
from scripts.scrape_results import Scrape, write_results
from scripts.scrape_source import (
    BASE_URL,
    BRA_SUBCATEGORY_SLUGS,
    CATEGORY_BN_MAP,
    COLOR_WORDS,
    HEADERS,
    INVALID_CATEGORY_SLUGS,
    POLICY_PAGES,
)
from scripts.scrape_steps import (
    Content,
    SourceShop,
    all_brands,
    find_products,
    read_content,
    read_home,
    read_products,
)
from scripts.scrape_text import (
    ALLOWED_HTML_TAGS,
    PRICE_RE,
    SOURCE_IDENTITY,
    clean_price,
    extract_csrf_token,
    extract_img_url,
    maybe_rebrand,
    rebrand_text,
    sanitize_html,
    slug_from_url,
)

__all__ = [
    "ALLOWED_HTML_TAGS",
    "ALLOWED_IMAGE_EXTS",
    "BACKEND_DIR",
    "BASE_URL",
    "BRA_SUBCATEGORY_SLUGS",
    "CATEGORY_BN_MAP",
    "COLOR_WORDS",
    "DATA_DIR",
    "HEADERS",
    "INVALID_CATEGORY_SLUGS",
    "MEDIA_DIR",
    "POLICY_PAGES",
    "PRICE_RE",
    "SOURCE_IDENTITY",
    "clean_price",
    "download_image",
    "extract_csrf_token",
    "extract_img_url",
    "fetch_text",
    "fetch_text_with_status",
    "main",
    "maybe_rebrand",
    "parse_blog_index_html",
    "parse_category_page_html",
    "parse_faq_html",
    "parse_home_html",
    "parse_product_html",
    "parse_sitemap_products",
    "post_home_section",
    "rebrand_text",
    "sanitize_html",
    "scrape_all",
    "slug_from_url",
]

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data" / "scraped"


async def scrape_all(
    limit: int | None,
    concurrency: int,
    skip_images: bool,
    skip_content: bool,
    data_dir: Path | None = None,
    media_root: Path | None = None,
    rebrand: bool = True,
) -> dict[str, Any]:
    out_data_dir = data_dir or DATA_DIR
    out_media_dir = (media_root / "scraped") if media_root else MEDIA_DIR
    out_data_dir.mkdir(parents=True, exist_ok=True)
    out_media_dir.mkdir(parents=True, exist_ok=True)
    image_stats = {"downloaded": 0, "cached": 0, "failed": 0}

    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as client:
        shop = SourceShop(client, asyncio.Semaphore(concurrency), rebrand)
        home = await read_home(shop)
        products, failed_products = await read_products(shop, home, await find_products(shop, home, limit))
        content = Content() if skip_content else await read_content(shop, home)
        scrape = Scrape(
            categories=home.categories,
            brands=all_brands(content.brands, products),
            products=products,
            banners=home.banners,
            blogs=content.blogs,
            pages=content.pages,
            faqs=content.faqs,
            failed_products=failed_products,
        )
        if not skip_images:
            print(f"[5/5] Downloading images locally to {out_media_dir} ...")
            store = ImageStore(client, asyncio.Semaphore(max(concurrency, 8)), out_media_dir, image_stats)
            scrape = await store.keep_all(scrape)

    report = write_results(out_data_dir, scrape, image_stats)
    print("Scrape complete:", report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape brashopbd.com catalog and content.")
    parser.add_argument("--limit", type=int, default=None, help="Limit number of products to scrape.")
    parser.add_argument("--concurrency", type=int, default=6, help="Max concurrent HTTP requests.")
    parser.add_argument("--skip-images", action="store_true", help="Skip downloading images locally.")
    parser.add_argument("--skip-content", action="store_true", help="Skip blogs, FAQs, and policy pages.")
    parser.add_argument("--data-dir", type=Path, default=None, help="Output directory for scraped JSON.")
    parser.add_argument(
        "--media-root",
        type=Path,
        default=None,
        help="Media root directory (writes under <media-root>/scraped).",
    )
    parser.add_argument(
        "--no-rebrand",
        action="store_true",
        help=f"Preserve original brashopbd.com text instead of rebranding to {STORE_NAME}.",
    )
    args = parser.parse_args()
    asyncio.run(
        scrape_all(
            args.limit,
            args.concurrency,
            args.skip_images,
            args.skip_content,
            data_dir=args.data_dir,
            media_root=args.media_root,
            rebrand=not args.no_rebrand,
        )
    )


if __name__ == "__main__":
    main()
