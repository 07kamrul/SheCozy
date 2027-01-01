"""Go through the source shop: the home page, the lists of products, the products, then the other content."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterable
from dataclasses import dataclass, field

import httpx
from bs4 import BeautifulSoup

from scripts.scrape_content import (
    parse_blog_index_html,
    parse_blog_post_html,
    parse_brands_html,
    parse_faq_html,
    parse_policy_html,
)
from scripts.scrape_http import fetch_text, fetch_text_with_status, post_home_section
from scripts.scrape_listings import (
    merge_categories,
    parse_category_page_html,
    parse_home_html,
    parse_sitemap_products,
)
from scripts.scrape_product import parse_product_html
from scripts.scrape_source import BASE_URL, POLICY_PAGES, Row
from scripts.scrape_text import extract_csrf_token, slug_from_url

PRODUCTS_PER_BATCH = 30


@dataclass(frozen=True)
class SourceShop:
    """An open connection to the source shop. `sem` limits how many requests run at the same time."""

    client: httpx.AsyncClient
    sem: asyncio.Semaphore
    rebrand: bool

    async def get(self, url: str) -> str | None:
        return await fetch_text(self.client, url, self.sem)


@dataclass(frozen=True)
class HomePage:
    categories: list[Row]
    banners: list[Row]
    about_us_html: str
    featured_slugs: frozenset[str]
    best_seller_rank: dict[str, int]
    product_urls: list[str]


@dataclass(frozen=True)
class Content:
    """What the source shop has besides products."""

    brands: list[Row] = field(default_factory=list)
    blogs: list[Row] = field(default_factory=list)
    faqs: list[Row] = field(default_factory=list)
    pages: list[Row] = field(default_factory=list)


async def read_home(shop: SourceShop) -> HomePage:
    """The home page with the parts it loads later, and the page that lists the categories."""
    print(f"[1/5] Fetching homepage, categories, and AJAX home sections: {BASE_URL}")
    html = await shop.get(BASE_URL)
    if not html:
        raise RuntimeError(f"Failed to fetch {BASE_URL}")
    parsed = parse_home_html(html, rebrand=shop.rebrand)
    categories_html = await shop.get(f"{BASE_URL}/categories")
    csrf = extract_csrf_token(html)
    featured_html, best_html, home_categories_html = await asyncio.gather(
        post_home_section(shop.client, "featured", csrf, shop.sem),
        post_home_section(shop.client, "best_selling", csrf, shop.sem),
        post_home_section(shop.client, "home_categories", csrf, shop.sem),
    )
    categories = {category["slug"]: category for category in parsed["categories"]}
    for page in (categories_html, home_categories_html):
        categories = merge_categories(categories, BeautifulSoup(page or "", "lxml"))
    featured, best = _listed_products(featured_html), _listed_products(best_html)
    home = HomePage(
        categories=list(categories.values()),
        banners=parsed["banners"],
        about_us_html=parsed["about_us_html"],
        featured_slugs=frozenset(slug_from_url(url, "product") for url in featured),
        best_seller_rank={slug_from_url(url, "product"): rank for rank, url in enumerate(best, start=1)},
        product_urls=[*featured, *best, *_listed_products(home_categories_html)],
    )
    print(
        f"      Found {len(home.categories)} categories, {len(home.banners)} hero banners, "
        f"{len(home.featured_slugs)} featured, {len(home.best_seller_rank)} best-selling."
    )
    return home


def _listed_products(html: str | None) -> list[str]:
    return parse_category_page_html(html, "")["product_urls"] if html else []


async def find_products(shop: SourceShop, home: HomePage, limit: int | None) -> dict[str, list[str]]:
    """The address of every product, with the categories it is listed in.

    The category pages come first. /search, the sitemap and the home page then add what is in no category.
    """
    print("[2/5] Discovering products across categories, /search, and /sitemap.xml...")
    listed: list[tuple[str, str | None]] = []
    for category in home.categories:
        urls = await _all_listed_products(shop, category["url"])
        listed.extend((url, category["slug"]) for url in urls)
    listed.extend((url, None) for url in await _all_listed_products(shop, f"{BASE_URL}/search"))
    sitemap = await shop.get(f"{BASE_URL}/sitemap.xml")
    listed.extend((url, None) for url in [*parse_sitemap_products(sitemap or ""), *home.product_urls])

    found = _categories_by_url(listed)
    urls = list(found)[:limit]
    print(f"      Discovered {len(found)} unique products (scraping {len(urls)}).")
    return {url: found[url] for url in urls}


async def _all_listed_products(shop: SourceShop, url: str) -> list[str]:
    """The products on a list and on its further pages."""
    html = await shop.get(url)
    if not html:
        return []
    first = parse_category_page_html(html, "")
    others = await asyncio.gather(*[shop.get(f"{url}?page={n}") for n in range(2, first["max_page"] + 1)])
    return [*first["product_urls"], *(product for other in others for product in _listed_products(other))]


def _categories_by_url(listed: Iterable[tuple[str, str | None]]) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for url, category in listed:
        categories = found.setdefault(url, [])
        if category and category not in categories:
            categories.append(category)
    return found


async def read_products(
    shop: SourceShop, home: HomePage, categories_by_url: dict[str, list[str]]
) -> tuple[list[Row], list[Row]]:
    """The products, and the pages that could not be read. Both are in the order in which they arrived."""
    print("[3/5] Scraping product detail pages...")
    products: list[Row] = []
    failed: list[Row] = []

    async def read_one(url: str) -> None:
        html, status_code, reason = await fetch_text_with_status(shop.client, url, shop.sem)
        if not html:
            failed.append({"url": url, "status_code": status_code, "reason": reason or "fetch_failed"})
            return
        try:
            product = parse_product_html(html, url, categories_by_url[url], rebrand=shop.rebrand)
        except Exception as exc:
            failed.append({"url": url, "status_code": 200, "reason": f"parse_error:{type(exc).__name__}"})
            return
        slug = product["slug"]
        products.append(
            {
                **product,
                "is_featured": slug in home.featured_slugs,
                "best_seller_rank": home.best_seller_rank.get(slug),
            }
        )

    urls = list(categories_by_url)
    for start in range(0, len(urls), PRODUCTS_PER_BATCH):  # batches, to show progress
        batch = urls[start : start + PRODUCTS_PER_BATCH]
        await asyncio.gather(*[read_one(url) for url in batch])
        print(f"      Products scraped: {start + len(batch)}/{len(urls)}")

    await _attach_bangla_titles(shop, products)
    return products, failed


async def _attach_bangla_titles(shop: SourceShop, products: list[Row]) -> None:
    """Fetch Bangla product titles (`name_bn`) using a separate session switched to `bd` locale."""
    from scripts.scrape_product import parse_product_bn_title
    from scripts.scrape_source import HEADERS

    if not products:
        return
    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as bn_client:
        home_html, _, _ = await fetch_text_with_status(bn_client, BASE_URL, shop.sem)
        csrf = extract_csrf_token(home_html or "")
        if not csrf:
            return
        try:
            await bn_client.post(
                f"{BASE_URL}/language",
                data={"_token": csrf, "locale": "bd"},
                headers={"X-CSRF-TOKEN": csrf, "X-Requested-With": "XMLHttpRequest"},
            )
        except httpx.HTTPError:
            return

        async def fetch_bn(product: Row) -> None:
            url = product.get("url") or f"{BASE_URL}/product/{product['slug']}"
            html, _, _ = await fetch_text_with_status(bn_client, url, shop.sem)
            if html:
                title_bn = parse_product_bn_title(html)
                if title_bn:
                    product["name_bn"] = title_bn

        for start in range(0, len(products), PRODUCTS_PER_BATCH):
            batch = products[start : start + PRODUCTS_PER_BATCH]
            await asyncio.gather(*(fetch_bn(p) for p in batch))


async def read_content(shop: SourceShop, home: HomePage) -> Content:
    print("[4/5] Scraping brands, blogs, FAQs, and policy pages...")
    brands_html = await shop.get(f"{BASE_URL}/brands")
    blogs = await _read_blogs(shop)
    faq_html = await shop.get(f"{BASE_URL}/faq")
    pages = await _read_policy_pages(shop, home.about_us_html)
    return Content(
        brands=parse_brands_html(brands_html or ""),
        blogs=blogs,
        faqs=parse_faq_html(faq_html or "", rebrand=shop.rebrand),
        pages=pages,
    )


async def _read_blogs(shop: SourceShop) -> list[Row]:
    index = await shop.get(f"{BASE_URL}/blog")
    blogs: list[Row] = []
    for entry in parse_blog_index_html(index or ""):
        html = await shop.get(entry["url"])
        if html:
            taken_slugs = {blog["slug"] for blog in blogs}
            blogs.append(parse_blog_post_html(html, entry, taken_slugs, rebrand=shop.rebrand))
    return blogs


async def _read_policy_pages(shop: SourceShop, footer_about_us: str) -> list[Row]:
    pages: list[Row] = []
    for slug, title_en, title_bn in POLICY_PAGES:
        html = await shop.get(f"{BASE_URL}/{slug}")
        if html:
            content = parse_policy_html(html, rebrand=shop.rebrand)
        elif slug == "about-us" and footer_about_us:
            content = footer_about_us
        else:
            continue
        pages.append({"slug": slug, "title_en": title_en, "title_bn": title_bn, "content_en": content})
    return pages


def all_brands(listed: list[Row], products: list[Row]) -> list[Row]:
    """The brands that the source shop lists, then those that only a product page names."""
    brands = {brand["slug"]: brand for brand in listed}
    for name in [product["brand"] for product in products if product["brand"]]:
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if slug and slug not in brands:
            brands[slug] = {"slug": slug, "name": name[:120], "logo_url": None}
    return list(brands.values())
