"""Read the pages of the source shop that lead to others: home page, categories, product lists, sitemap."""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from typing import Any
from urllib.parse import parse_qs, urljoin, urlparse

from bs4 import BeautifulSoup, Tag

from scripts.scrape_source import (
    ALL_BRAS_SLUG,
    BASE_URL,
    BRA_SUBCATEGORY_SLUGS,
    CATEGORY_BN_MAP,
    INVALID_CATEGORY_SLUGS,
    Row,
)
from scripts.scrape_text import (
    attr_text,
    extract_img_url,
    maybe_rebrand,
    page_address,
    sanitize_html,
    slug_from_url,
    text_of,
)

MAX_BANNERS = 10
LONGEST_BETTER_NAME = 60


def parse_home_html(html: str, rebrand: bool = True) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    categories = _with_parent_of_bras(merge_categories({}, soup))
    return {
        "banners": _hero_banners(soup, rebrand),
        "categories": list(categories.values()),
        "about_us_html": _footer_about_us(soup, rebrand),
    }


def _hero_banners(soup: BeautifulSoup, rebrand: bool) -> list[Row]:
    """The slides at the top. Desktop and phone pictures come in separate carousels, in the same order."""
    area = soup.select_one(".home-banner-area")
    slides: dict[str, list[Row]] = {"desktop": [], "phone": [], "any": []}
    for carousel in area.select(".aiz-carousel") if area else []:
        slides[_screen_of(carousel)].extend(_carousel_slides(carousel, rebrand))
    phone = slides["phone"]
    return [
        {
            "title": slide["title"],
            "image_url": slide["image_url"],
            "image_mobile": (phone[order:] or phone or [slide])[0]["image_url"],
            "link_url": slide["link_url"],
            "sort_order": order,
        }
        for order, slide in enumerate((slides["desktop"] or slides["any"] or phone)[:MAX_BANNERS])
    ]


def _screen_of(carousel: Tag) -> str:
    classes = attr_text(carousel, "class").split()
    if "d-lg-block" in classes:
        return "desktop"
    return "phone" if "d-lg-none" in classes else "any"


def _carousel_slides(carousel: Tag, rebrand: bool) -> list[Row]:
    slides: dict[str, Row] = {}
    for img in carousel.select("img"):
        url = extract_img_url(img)
        alt = attr_text(img, "alt").strip()
        link = img.find_parent("a")
        # Category tile thumbnails sometimes sit inside .home-banner-area; their links are centred.
        is_tile = "text-center" in attr_text(link, "class").split()
        if not url or url in slides or is_tile or "icon" in alt.lower():
            continue
        slides[url] = {
            "title": maybe_rebrand(alt, rebrand)[:120] or f"Banner {len(slides) + 1}",
            "image_url": url,
            "link_url": _banner_link(attr_text(link, "href")),
        }
    return list(slides.values())


def _banner_link(href: str) -> str:
    cleaned = href.strip()
    if not cleaned or cleaned == "#" or cleaned.lower().startswith("javascript:"):
        return "/shop"
    if cleaned.startswith(BASE_URL):
        cleaned = urlparse(cleaned).path or "/shop"
    return cleaned if cleaned.startswith("/") else "/shop"


def merge_categories(known: Mapping[str, Row], soup: BeautifulSoup) -> dict[str, Row]:
    """The known categories plus those linked on this page, which also fill in what the known ones miss."""
    categories = dict(known)
    for link in soup.select("a[href*='/category/']"):
        slug = slug_from_url(attr_text(link, "href"), "category")
        if slug in INVALID_CATEGORY_SLUGS or " " in slug:
            continue
        found = _linked_category(link, slug)
        categories[slug] = _fill_in(categories[slug], found) if slug in categories else found
    return categories


def _linked_category(link: Tag, slug: str) -> Row:
    img = link.select_one("img")
    name = text_of(link) or attr_text(img, "alt").strip() or slug.replace("-", " ").title()
    return {
        "slug": slug,
        "name_en": name[:120],
        "name_bn": CATEGORY_BN_MAP.get(slug),
        "url": urljoin(BASE_URL, f"/category/{slug}"),
        "image_url": extract_img_url(img),
        "parent_slug": ALL_BRAS_SLUG if slug in BRA_SUBCATEGORY_SLUGS else None,
    }


def _fill_in(known: Row, found: Row) -> Row:
    is_better_name = len(known["name_en"]) < len(found["name_en"]) <= LONGEST_BETTER_NAME
    return {
        **known,
        "name_en": found["name_en"] if is_better_name else known["name_en"],
        "image_url": known["image_url"] or found["image_url"],
    }


def _with_parent_of_bras(categories: dict[str, Row]) -> dict[str, Row]:
    """Add the category that holds the kinds of bra when a page links to those but not to it."""
    is_needed = any(category["parent_slug"] == ALL_BRAS_SLUG for category in categories.values())
    if not is_needed or ALL_BRAS_SLUG in categories:
        return categories
    parent = {
        "slug": ALL_BRAS_SLUG,
        "name_en": "All Type Bra",
        "name_bn": CATEGORY_BN_MAP[ALL_BRAS_SLUG],
        "url": urljoin(BASE_URL, f"/category/{ALL_BRAS_SLUG}"),
        "image_url": None,
        "parent_slug": None,
    }
    return {**categories, ALL_BRAS_SLUG: parent}


def _footer_about_us(soup: BeautifulSoup, rebrand: bool) -> str:
    """The "About us" text of the footer, used when the /about-us page is missing."""
    footer = soup.select_one("section.footer-widget, footer")
    for column in footer.select(".col-lg-4, .col-xl-4, .col-md-4, .my-3, div") if footer else []:
        text = text_of(column)
        if text.lower().startswith("about us") and 60 <= len(text) <= 2000:
            return sanitize_html(str(column), rebrand=rebrand)
    return ""


def parse_category_page_html(html: str, category_slug: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    products = soup.select(".aiz-card-box a[href*='/product/'], a[href*='/product/']")
    pages = [_page_number(attr_text(link, "href")) for link in soup.select(".pagination a[href]")]
    return {
        "category_slug": category_slug,
        "product_urls": _product_urls(attr_text(link, "href") for link in products),
        "max_page": max([1, *pages]),
    }


def _page_number(href: str) -> int:
    """The page that a pagination link opens; 1 when it does not say."""
    values = parse_qs(urlparse(href).query).get("page", ["1"])
    try:
        return int(values[0])
    except ValueError:
        return 1


def parse_sitemap_products(xml_text: str) -> list[str]:
    return _product_urls(re.findall(r"<loc>\s*(.*?)\s*</loc>", xml_text))


def _product_urls(links: Iterable[str]) -> list[str]:
    return list(dict.fromkeys(page_address(link) for link in links if "/product/" in link))
