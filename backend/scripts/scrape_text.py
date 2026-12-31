"""Read and clean the text, links and prices of a scraped page."""

from __future__ import annotations

import re
from urllib.parse import unquote, urljoin, urlparse

import nh3
from bs4 import Tag

from app.core.brand import PLACEHOLDER_PHONE, STORE_DOMAIN, STORE_NAME
from scripts.scrape_source import BASE_URL

ALLOWED_HTML_TAGS = {
    "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "table", "thead", "tbody",
    "tr", "th", "td", "blockquote", "span", "div", "a",
}

PRICE_RE = re.compile(r"৳\s*([\d,]+(?:\.\d{1,2})?)")

# How the source shop names itself and can be reached, and what --rebrand puts there. Order matters: its
# Gmail address has to go before the shop name inside it is replaced.
SOURCE_IDENTITY: list[tuple[re.Pattern[str], str]] = [
    (re.compile(pattern, re.I), replacement)
    for pattern, replacement in (
        (r"\b[\w.+-]*brashop[\w.+-]*@(?!brashopbd\.com)[\w-]+(?:\.[\w-]+)+", f"care@{STORE_DOMAIN}"),
        (r"https?://(?:www\.)?brashopbd\.com", f"https://{STORE_DOMAIN}"),
        (r"\bbrashopbd\.com\b", STORE_DOMAIN),
        (r"\bBra\s*Shop(?:\s*BD)?\b", STORE_NAME),
        (r"(?:\+?88)?0?(?:9638[-\s]?078908|1920[-\s]?964827)", PLACEHOLDER_PHONE),
    )
]


def text_of(tag: Tag | None) -> str:
    """The text a visitor sees in a tag; empty when the tag is missing."""
    return tag.get_text(" ", strip=True) if tag else ""


def attr_text(tag: Tag | None, name: str) -> str:
    """One attribute as text; empty when the tag or the attribute is missing."""
    return " ".join(tag.get_attribute_list(name)) if tag else ""


def slug_from_url(url: str, prefix: str) -> str:
    path = urlparse(url).path.rstrip("/")
    marker = f"/{prefix}/"
    if marker in path:
        return unquote(path.split(marker, 1)[1].split("/")[0]).strip()
    return unquote(path.rsplit("/", 1)[-1]).strip()


def page_address(link: str) -> str:
    """The full address behind a link, without its query and fragment."""
    return urljoin(BASE_URL, link.split("?")[0].split("#")[0])


def extract_img_url(img: Tag | None) -> str | None:
    for attr in ("data-src", "src"):
        val = attr_text(img, attr).strip()
        if not val or val.startswith("data:") or "placeholder" in val.lower():
            continue
        return urljoin(BASE_URL, val)
    return None


def clean_price(text: str) -> float | None:
    m = PRICE_RE.search(text.replace("\xa0", " "))
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", ""))
    except ValueError:
        return None


def rebrand_text(text: str) -> str:
    if not text:
        return text
    for pattern, replacement in SOURCE_IDENTITY:
        text = pattern.sub(replacement, text)
    return text


def maybe_rebrand(text: str, rebrand: bool = True) -> str:
    return rebrand_text(text) if rebrand else text


def sanitize_html(html: str, rebrand: bool = True) -> str:
    if not html:
        return ""
    cleaned = nh3.clean(html, tags=ALLOWED_HTML_TAGS)
    return maybe_rebrand(cleaned, rebrand)


def extract_csrf_token(html: str) -> str | None:
    m = re.search(r'<meta[^>]+name=["\']csrf-token["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
    if m:
        return m.group(1).strip()
    m = re.search(r'content=["\']([^"\']+)["\'][^>]+name=["\']csrf-token["\']', html, re.I)
    return m.group(1).strip() if m else None
