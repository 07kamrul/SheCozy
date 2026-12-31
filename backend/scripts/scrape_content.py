"""Read the brands, blog, FAQ and policy pages of the source shop."""

from __future__ import annotations

import hashlib
import re
from collections.abc import Collection
from typing import Any

from bs4 import BeautifulSoup, Tag

from scripts.scrape_source import Row
from scripts.scrape_text import (
    attr_text,
    extract_img_url,
    maybe_rebrand,
    page_address,
    sanitize_html,
    slug_from_url,
    text_of,
)

DEFAULT_BLOG_CATEGORY = "Care & Hygiene"
NOT_A_COVER = ("play.png", "app.png", "logo")


def _longest(blocks: list[Tag]) -> Tag | None:
    """The block with the most text: the body of a page rather than its title bar."""
    return max(blocks, key=lambda block: len(text_of(block)), default=None)


def parse_faq_html(html: str, rebrand: bool = True) -> list[dict[str, Any]]:
    """Parse numbered FAQ Q&As from brashopbd.com/faq into structured Faq records."""
    soup = BeautifulSoup(html, "lxml")
    body = _longest(soup.select("section.mb-4:not(.pt-4) .p-4.bg-white, section.mb-4:not(.pt-4)"))
    if body is None:
        return []

    raw_text = maybe_rebrand(body.get_text("\n", strip=True), rebrand)
    # Split on numbered headings like "1. How do I place an order?"
    pattern = re.compile(r"(?:^|\n)\s*(\d+)\.\s+([^\n?]{5,280}\?)\s*\n?")
    matches = list(pattern.finditer(raw_text))
    faqs: list[dict[str, Any]] = []
    for idx, m in enumerate(matches):
        question = re.sub(r"\s+", " ", m.group(2)).strip()[:300]
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_text)
        answer = re.sub(r"\s+", " ", raw_text[start:end]).strip()
        if not question or not answer:
            continue
        faqs.append(
            {
                "group": "General",
                "question_en": question,
                "answer_en": answer,
                "sort_order": len(faqs),
            }
        )
    return faqs


def parse_brands_html(html: str) -> list[Row]:
    brands: dict[str, Row] = {}
    for link in BeautifulSoup(html, "lxml").select("a[href*='/brand/']"):
        slug = slug_from_url(attr_text(link, "href"), "brand")
        if not slug or slug in brands:
            continue
        img = link.select_one("img")
        name = text_of(link) or attr_text(img, "alt") or slug.replace("-", " ").title()
        brands[slug] = {"slug": slug, "name": name.strip()[:120], "logo_url": extract_img_url(img)}
    return list(brands.values())


def parse_blog_index_html(html: str) -> list[dict[str, Any]]:
    """Extract blog post URLs, category names, and fallback titles/covers from /blog."""
    soup = BeautifulSoup(html, "lxml")
    entries: dict[str, Row] = {}
    for card in soup.select(".card, article, .aiz-card-box"):
        href = attr_text(card.select_one("a[href*='/blog/']"), "href")
        url = page_address(href)
        if href and url not in entries:
            cover_url = extract_img_url(card.select_one("img"))
            entries[url] = {"url": url, "category": _card_category(card), "cover_url": cover_url}
    if entries:
        return list(entries.values())

    # Fallback if blog cards don't use .card/.article wrappers
    links = [page_address(attr_text(link, "href")) for link in soup.select("a[href*='/blog/']")]
    return [
        {"url": url, "category": DEFAULT_BLOG_CATEGORY, "cover_url": None} for url in dict.fromkeys(links)
    ]


def _card_category(card: Tag) -> str:
    text = text_of(card.select_one(".opacity-50, .badge, .text-primary, .fs-12"))
    # Filter out dates or numeric view counts
    is_name = bool(text) and not re.match(r"^\d", text) and len(text) <= 40
    return text if is_name else DEFAULT_BLOG_CATEGORY


def parse_blog_post_html(html: str, entry: Row, taken_slugs: Collection[str], rebrand: bool = True) -> Row:
    """One post. `entry` is what the blog index says about it."""
    soup = BeautifulSoup(html, "lxml")
    url = entry["url"]
    slug = slug_from_url(url, "blog")
    heading = soup.select_one("h1, h2.fs-20")
    body = soup.select_one(".bs-w10-txt, .bs-w10-body, .aiz-editor-data, .card-body .mb-4, article")
    title = maybe_rebrand(text_of(heading), rebrand)[:200] if heading else slug
    if not slug or set(slug) == {"-"} or slug in taken_slugs:
        # Its own slug is of no use; this one is the same again in the next run.
        slug = f"post-{hashlib.sha1(f'{url}|{title}'.encode()).hexdigest()[:8]}"
    return {
        "slug": slug,
        "title": title,
        "excerpt": maybe_rebrand(text_of(body), rebrand)[:300] if body else None,
        "content_html": sanitize_html(str(body), rebrand=rebrand) if body else "",
        "cover_url": entry.get("cover_url") or _first_picture(soup),
        "category": entry.get("category") or DEFAULT_BLOG_CATEGORY,
    }


def _first_picture(soup: BeautifulSoup) -> str | None:
    images = soup.select(".bs-w10-card img, section img.img-fluid, section img")
    urls = [url for url in map(extract_img_url, images) if url]
    return next((url for url in urls if not any(part in url.lower() for part in NOT_A_COVER)), None)


def parse_policy_html(html: str, rebrand: bool = True) -> str:
    """The body of a policy page as safe HTML; empty when the page has none."""
    soup = BeautifulSoup(html, "lxml")
    body = _longest(soup.select("section.mb-4:not(.pt-4), .p-4.bg-white, section.mb-4 .container, main"))
    return sanitize_html(str(body), rebrand=rebrand) if body else ""
