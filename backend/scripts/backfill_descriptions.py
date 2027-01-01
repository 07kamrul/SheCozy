"""Backfill missing/trivial product descriptions and Bangla titles into datastored JSON and DB.

Usage:
    # Fill empty/trivial descriptions in existing DB rows from datastored/data/products.json:
    python -m scripts.backfill_descriptions --db-only

    # Live-scrape missing descriptions & Bangla titles from brashopbd.com into JSON + DB:
    python -m scripts.backfill_descriptions --scrape-missing --db

    # Ensure every entry in products.json has a non-trivial structured description:
    python -m scripts.backfill_descriptions --enrich-json
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select

from app.core.db import SessionFactory
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Product
from scripts.import_products import is_trivial_description
from scripts.scrape_http import fetch_text_with_status
from scripts.scrape_product import (
    build_fallback_description_html,
    parse_product_bn_title,
    parse_product_html,
)
from scripts.scrape_source import BASE_URL, HEADERS
from scripts.scrape_text import extract_csrf_token, sanitize_html

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PRODUCTS_JSON = BACKEND_DIR / "datastored" / "data" / "products.json"


def _load_products(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, list) else []


def _save_products(path: Path, products: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(products, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def enrich_json_offline(products_json: Path) -> int:
    """Guarantee every product in products.json has a clean, non-trivial description_html."""
    products = _load_products(products_json)
    updated = 0
    for spec in products:
        name_en = (spec.get("name_en") or spec.get("slug", "")).strip()
        if is_trivial_description(spec.get("description_html"), name_en):
            spec["description_html"] = build_fallback_description_html(
                name_en,
                categories=spec.get("categories") or [],
                sizes=spec.get("sizes") or [],
                colors=spec.get("colors") or [],
                brand=spec.get("brand"),
            )
            if not (spec.get("short_description") or "").strip():
                spec["short_description"] = name_en[:500]
            updated += 1
    if updated:
        _save_products(products_json, products)
    return updated


async def scrape_missing_from_source(
    products_json: Path, *, concurrency: int = 4, rebrand: bool = True
) -> tuple[int, int]:
    """Fetch live product descriptions (EN) and Bangla titles (BD locale) from brashopbd.com."""
    products = _load_products(products_json)
    if not products:
        return 0, 0
    sem = asyncio.Semaphore(max(1, concurrency))
    desc_updated = 0
    bn_updated = 0

    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as en_client:
        async def refresh_desc(spec: dict[str, Any]) -> None:
            nonlocal desc_updated
            name_en = (spec.get("name_en") or spec.get("slug", "")).strip()
            if not is_trivial_description(spec.get("description_html"), name_en):
                return
            url = spec.get("url") or f"{BASE_URL}/product/{spec['slug']}"
            html, _, _ = await fetch_text_with_status(en_client, url, sem)
            if not html:
                return
            parsed = parse_product_html(html, url, spec.get("categories") or [], rebrand=rebrand)
            if parsed.get("description_html") and not is_trivial_description(
                parsed["description_html"], name_en
            ):
                spec["description_html"] = parsed["description_html"]
                if parsed.get("short_description"):
                    spec["short_description"] = parsed["short_description"]
                desc_updated += 1

        await asyncio.gather(*(refresh_desc(spec) for spec in products))

    # Separate session switched to Bangla (`bd`) locale via POST /language for Bangla product titles.
    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as bn_client:
        home_html, _, _ = await fetch_text_with_status(bn_client, BASE_URL, sem)
        csrf = extract_csrf_token(home_html or "")
        if csrf:
            try:
                await bn_client.post(
                    f"{BASE_URL}/language",
                    data={"_token": csrf, "locale": "bd"},
                    headers={"X-CSRF-TOKEN": csrf, "X-Requested-With": "XMLHttpRequest"},
                )
            except httpx.HTTPError:
                csrf = None

        if csrf:
            async def refresh_bn(spec: dict[str, Any]) -> None:
                nonlocal bn_updated
                if (spec.get("name_bn") or "").strip():
                    return
                url = spec.get("url") or f"{BASE_URL}/product/{spec['slug']}"
                html, _, _ = await fetch_text_with_status(bn_client, url, sem)
                if not html:
                    return
                title_bn = parse_product_bn_title(html)
                if title_bn:
                    spec["name_bn"] = title_bn
                    bn_updated += 1

            await asyncio.gather(*(refresh_bn(spec) for spec in products))

    if desc_updated or bn_updated:
        _save_products(products_json, products)
    return desc_updated, bn_updated


async def backfill_database(
    products_json: Path, *, scrape_missing: bool = False, concurrency: int = 4
) -> dict[str, int]:
    """Store missing/trivial descriptions and Bangla titles of unpublished drafts in PostgreSQL."""
    by_slug = {str(p["slug"])[:200]: p for p in _load_products(products_json) if p.get("slug")}
    updated_desc = 0
    updated_bn = 0
    scraped_live = 0

    async with SessionFactory() as db:
        # Copied text may never reach a published product.
        rows = (
            await db.execute(
                select(Product).where(Product.deleted_at.is_(None), Product.status == "draft")
            )
        ).scalars().all()
        needs_live: list[Product] = []

        for product in rows:
            spec = by_slug.get(product.slug)
            if spec:
                incoming_html = (spec.get("description_html") or "").strip()
                if (
                    incoming_html
                    and is_trivial_description(product.description_html, product.name_en)
                    and not is_trivial_description(incoming_html, product.name_en)
                ):
                    product.description_html = sanitize_html(incoming_html, rebrand=True)
                    updated_desc += 1
                incoming_short = (spec.get("short_description") or "").strip()
                if not (product.short_description or "").strip() and incoming_short:
                    product.short_description = incoming_short[:500]
                incoming_bn = (spec.get("name_bn") or "").strip()
                if not (product.name_bn or "").strip() and incoming_bn:
                    product.name_bn = incoming_bn[:200]
                    updated_bn += 1
            elif is_trivial_description(product.description_html, product.name_en):
                needs_live.append(product)

        if scrape_missing and needs_live:
            sem = asyncio.Semaphore(max(1, concurrency))
            async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as client:
                async def fetch_live(prod: Product) -> None:
                    nonlocal scraped_live, updated_desc
                    url = f"{BASE_URL}/product/{prod.slug}"
                    html, _, _ = await fetch_text_with_status(client, url, sem)
                    if not html:
                        return
                    parsed = parse_product_html(html, url, [], rebrand=True)
                    if parsed.get("description_html") and not is_trivial_description(
                        parsed["description_html"], prod.name_en
                    ):
                        prod.description_html = sanitize_html(parsed["description_html"], rebrand=True)
                        if parsed.get("short_description") and not (prod.short_description or "").strip():
                            prod.short_description = parsed["short_description"][:500]
                        scraped_live += 1
                        updated_desc += 1

                await asyncio.gather(*(fetch_live(p) for p in needs_live))

        if updated_desc or updated_bn:
            await db.commit()

    if updated_desc or updated_bn:
        await invalidate_catalog_cache()
    return {
        "descriptions_updated": updated_desc,
        "bangla_titles_updated": updated_bn,
        "scraped_live": scraped_live,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Backfill missing product descriptions & Bangla titles."
    )
    parser.add_argument("--products-json", type=Path, default=DEFAULT_PRODUCTS_JSON)
    parser.add_argument(
        "--enrich-json", action="store_true", help="Fill trivial descriptions in products.json."
    )
    parser.add_argument(
        "--scrape-missing",
        action="store_true",
        help="Fetch missing descriptions & Bangla titles from brashopbd.com.",
    )
    parser.add_argument(
        "--db-only", action="store_true", help="Backfill existing DB rows from products.json."
    )
    parser.add_argument(
        "--db", action="store_true", help="Also write backfilled fields into PostgreSQL."
    )
    parser.add_argument("--concurrency", type=int, default=4)
    args = parser.parse_args()

    if args.scrape_missing:
        d_cnt, bn_cnt = asyncio.run(
            scrape_missing_from_source(args.products_json, concurrency=args.concurrency)
        )
        print(f"Scraped from brashopbd.com: descriptions={d_cnt}, bangla_titles={bn_cnt}")

    if args.enrich_json:
        enriched = enrich_json_offline(args.products_json)
        print(f"Enriched {enriched} products in {args.products_json}")

    if args.db or args.db_only:
        summary = asyncio.run(
            backfill_database(
                args.products_json,
                scrape_missing=args.scrape_missing,
                concurrency=args.concurrency,
            )
        )
        print("DB backfill summary:", summary)


if __name__ == "__main__":
    main()
