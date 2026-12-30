"""Async scraper for brashopbd.com -> backend/data/scraped/*.json + backend/media/scraped/.

Usage:
    cd backend
    python -m scripts.scrape_brashopbd [--limit N] [--concurrency 6] [--skip-images] [--skip-content]
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import hashlib
import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
import nh3
from bs4 import BeautifulSoup, Tag

from app.core.brand import PLACEHOLDER_PHONE, STORE_DOMAIN, STORE_NAME
from app.core.config import get_settings

BASE_URL = "https://brashopbd.com"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
}

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data" / "scraped"
# Images must land where the API serves /media from (UPLOAD_DIR, from the environment or .env).
MEDIA_DIR = Path(get_settings().media_root) / "scraped"

ALLOWED_HTML_TAGS = {
    "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "table", "thead", "tbody",
    "tr", "th", "td", "blockquote", "span", "div", "a",
}

ALLOWED_IMAGE_EXTS = {".webp", ".jpg", ".jpeg", ".png", ".gif", ".svg"}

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

POLICY_PAGES = [
    ("return-policy", "Return Policy", "রিটার্ন পলিসি"),
    ("privacy-policy", "Privacy Policy", "প্রাইভেসি পলিসি"),
    ("terms", "Terms & Conditions", "শর্তাবলী"),
    ("support-policy", "Support Policy", "সাপোর্ট পলিসি"),
    ("about-us", "About Us", "আমাদের সম্পর্কে"),
]

# Known parent -> child category hierarchy on brashopbd.com
BRA_SUBCATEGORY_SLUGS = {
    "padded-bra",
    "strapless-bra",
    "push-up-bra",
    "silicon-bra",
    "minimizer-bra",
    "sports-bra",
    "nursing-bra",
    "cotton-bra",
}

INVALID_CATEGORY_SLUGS = {"", "nav-element-list"}

CATEGORY_BN_MAP: dict[str, str] = {
    "all-type-bra": "সব ধরনের ব্রা",
    "padded-bra": "প্যাডেড ব্রা",
    "strapless-bra": "স্ট্র্যাপলেস ব্রা",
    "push-up-bra": "পুশ আপ ব্রা",
    "silicon-bra": "সিলিকন ব্রা",
    "minimizer-bra": "মিনিমাইজার ব্রা",
    "sports-bra": "স্পোর্টস ব্রা",
    "nursing-bra": "নার্সিং ব্রা",
    "cotton-bra": "কটন ব্রা",
    "bra-panty-set": "ব্রা প্যান্টি সেট",
    "panty": "প্যান্টি",
    "tops": "টপস",
    "nightwear": "নাইটওয়্যার",
    "intimate-outfit": "ইন্টিমেট আউটফিট",
    "shapewear": "শেপওয়্যার",
    "bikini-set": "বিকিনি সেট",
    "stocking": "স্টকিং",
    "body-suit": "বডি স্যুট",
    "accessories": "অ্যাক্সেসরিজ",
}

COLOR_WORDS = {
    "black", "white", "red", "pink", "blue", "skin", "nude", "purple",
    "green", "maroon", "grey", "gray", "beige", "navy", "yellow", "brown",
    "peach", "cream", "ash", "orange", "sky blue", "wine", "coffee",
}


def slug_from_url(url: str, prefix: str) -> str:
    path = urlparse(url).path.rstrip("/")
    marker = f"/{prefix}/"
    if marker in path:
        return unquote(path.split(marker, 1)[1].split("/")[0]).strip()
    return unquote(path.rsplit("/", 1)[-1]).strip()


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


def extract_img_url(img: Tag | None) -> str | None:
    if img is None:
        return None
    for attr in ("data-src", "src"):
        val = (img.get(attr) or "").strip()
        if not val or val.startswith("data:") or "placeholder" in val.lower():
            continue
        return urljoin(BASE_URL, val)
    return None


def _normalize_banner_link(href: str | None) -> str:
    if not href:
        return "/shop"
    cleaned = href.strip()
    if not cleaned or cleaned == "#" or cleaned.lower().startswith("javascript:"):
        return "/shop"
    if cleaned.startswith(BASE_URL):
        cleaned = urlparse(cleaned).path or "/shop"
    return cleaned if cleaned.startswith("/") else "/shop"


def _dedupe_ci(values: list[str]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for val in values:
        clean = val.strip()
        if not clean:
            continue
        low = clean.lower()
        if low not in seen:
            seen.add(low)
            out.append(clean)
    return out


def extract_csrf_token(html: str) -> str | None:
    m = re.search(r'<meta[^>]+name=["\']csrf-token["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
    if m:
        return m.group(1).strip()
    m = re.search(r'content=["\']([^"\']+)["\'][^>]+name=["\']csrf-token["\']', html, re.I)
    return m.group(1).strip() if m else None


def _extract_carousel_slides(carousel: Tag, rebrand: bool = True) -> list[dict[str, Any]]:
    slides: list[dict[str, Any]] = []
    seen: set[str] = set()
    for img in carousel.select("img"):
        src = extract_img_url(img)
        if not src or src in seen:
            continue
        alt = (img.get("alt") or "").strip()
        if "icon" in alt.lower():
            continue
        link_tag = img.find_parent("a")
        href = link_tag.get("href") if link_tag else None
        # Skip category tile thumbnails that sometimes sit inside .home-banner-area
        if link_tag and "text-center" in (link_tag.get("class") or []):
            continue
        seen.add(src)
        slides.append(
            {
                "title": maybe_rebrand(alt, rebrand)[:120] or f"Banner {len(slides) + 1}",
                "image_url": src,
                "link_url": _normalize_banner_link(href),
            }
        )
    return slides


def _merge_categories_from_soup(soup: BeautifulSoup, categories: dict[str, dict[str, Any]]) -> None:
    for a in soup.select("a[href*='/category/']"):
        href = a.get("href") or ""
        slug = slug_from_url(href, "category")
        if not slug or slug in INVALID_CATEGORY_SLUGS or " " in slug:
            continue
        img = a.select_one("img")
        img_url = extract_img_url(img)
        name = a.get_text(" ", strip=True)
        if not name and img:
            name = (img.get("alt") or "").strip()
        if not name:
            name = slug.replace("-", " ").title()
        existing = categories.get(slug)
        if existing is None:
            categories[slug] = {
                "slug": slug,
                "name_en": name[:120],
                "name_bn": CATEGORY_BN_MAP.get(slug),
                "url": urljoin(BASE_URL, f"/category/{slug}"),
                "image_url": img_url,
                "parent_slug": "all-type-bra" if slug in BRA_SUBCATEGORY_SLUGS else None,
            }
        else:
            if not existing["image_url"] and img_url:
                existing["image_url"] = img_url
            if not existing.get("name_bn") and slug in CATEGORY_BN_MAP:
                existing["name_bn"] = CATEGORY_BN_MAP[slug]
            if len(name) > len(existing["name_en"]) and len(name) <= 60:
                existing["name_en"] = name


def parse_home_html(html: str, rebrand: bool = True) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")

    # Hero banners: separate desktop (.d-lg-block) and mobile (.d-lg-none) carousels
    banners: list[dict[str, Any]] = []
    banner_area = soup.select_one(".home-banner-area")
    if banner_area:
        desktop_slides: list[dict[str, Any]] = []
        mobile_slides: list[dict[str, Any]] = []
        generic_slides: list[dict[str, Any]] = []
        for car in banner_area.select(".aiz-carousel"):
            classes = set(car.get("class") or [])
            slides = _extract_carousel_slides(car, rebrand=rebrand)
            if "d-lg-block" in classes:
                desktop_slides.extend(slides)
            elif "d-lg-none" in classes:
                mobile_slides.extend(slides)
            else:
                generic_slides.extend(slides)

        primary = desktop_slides or generic_slides or mobile_slides
        for idx, slide in enumerate(primary[:10]):
            mobile_img = (
                mobile_slides[idx]["image_url"]
                if idx < len(mobile_slides)
                else (mobile_slides[0]["image_url"] if mobile_slides else slide["image_url"])
            )
            banners.append(
                {
                    "title": slide["title"],
                    "image_url": slide["image_url"],
                    "image_mobile": mobile_img,
                    "link_url": slide["link_url"],
                    "sort_order": idx,
                }
            )

    # Categories from all links to /category/
    categories: dict[str, dict[str, Any]] = {}
    _merge_categories_from_soup(soup, categories)

    # Ensure parent "all-type-bra" exists if any bra subcategory exists
    if any(c["parent_slug"] == "all-type-bra" for c in categories.values()):
        categories.setdefault(
            "all-type-bra",
            {
                "slug": "all-type-bra",
                "name_en": "All Type Bra",
                "name_bn": CATEGORY_BN_MAP["all-type-bra"],
                "url": urljoin(BASE_URL, "/category/all-type-bra"),
                "image_url": None,
                "parent_slug": None,
            },
        )

    # Extract footer About Us copy (used as fallback when /about-us returns 404)
    about_us_html = ""
    footer = soup.select_one("section.footer-widget, footer")
    if footer:
        for col in footer.select(".col-lg-4, .col-xl-4, .col-md-4, .my-3, div"):
            txt = col.get_text(" ", strip=True)
            if txt.lower().startswith("about us") and 60 <= len(txt) <= 2000:
                about_us_html = sanitize_html(str(col), rebrand=rebrand)
                break

    return {
        "banners": banners,
        "categories": list(categories.values()),
        "about_us_html": about_us_html,
    }


def parse_category_page_html(html: str, category_slug: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    product_urls: list[str] = []
    seen: set[str] = set()
    for a in soup.select(".aiz-card-box a[href*='/product/'], a[href*='/product/']"):
        href = a.get("href") or ""
        if "/product/" not in href:
            continue
        full = urljoin(BASE_URL, href.split("?")[0].split("#")[0])
        if full not in seen:
            seen.add(full)
            product_urls.append(full)

    # Max page number from pagination links
    max_page = 1
    for a in soup.select(".pagination a[href]"):
        href = a.get("href") or ""
        qs = parse_qs(urlparse(href).query)
        if "page" in qs:
            try:
                p = int(qs["page"][0])
                if p > max_page:
                    max_page = p
            except ValueError:
                pass

    return {
        "category_slug": category_slug,
        "product_urls": product_urls,
        "max_page": max_page,
    }


def parse_sitemap_products(xml_text: str) -> list[str]:
    urls: list[str] = []
    seen: set[str] = set()
    for loc in re.findall(r"<loc>\s*(.*?)\s*</loc>", xml_text):
        if "/product/" not in loc:
            continue
        full = urljoin(BASE_URL, loc.split("?")[0].split("#")[0])
        if full not in seen:
            seen.add(full)
            urls.append(full)
    return urls


def parse_product_html(
    html: str, url: str, category_slugs: list[str], rebrand: bool = True
) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    slug = slug_from_url(url, "product")

    h1 = soup.select_one("h1")
    name_en = (h1.get_text(" ", strip=True) if h1 else slug.replace("-", " ").title())[:200]

    # SEO metadata
    title_tag = soup.select_one("title")
    seo_title = (
        maybe_rebrand(title_tag.get_text(" ", strip=True), rebrand)[:160]
        if title_tag
        else name_en[:160]
    )
    meta_desc = soup.select_one("meta[name='description']")
    seo_description = (
        maybe_rebrand((meta_desc.get("content") or "").strip(), rebrand)[:320] if meta_desc else None
    )
    if seo_description == "":
        seo_description = None

    # Price: search inside the main product info container (parent of form#option-choice-form)
    form = soup.select_one("form#option-choice-form")
    price_scope = form.parent if form and form.parent else soup
    price: float | None = None
    compare_at_price: float | None = None

    # Active eCommerce puts original price in <del> and current/sale price in strong.h4 / strong.h2
    del_el = price_scope.select_one("del")
    if del_el:
        compare_at_price = clean_price(del_el.get_text(" ", strip=True))

    for sel in (
        "strong.h4.text-primary",
        "strong.h4",
        "strong.h2",
        ".h2.fw-600.text-primary",
        ".h4.fw-600.text-primary",
        "strong.text-primary",
        ".text-primary strong",
        ".fs-20.fw-600",
    ):
        for el in price_scope.select(sel):
            if el.find_parent("del") is not None:
                continue
            val = clean_price(el.get_text(" ", strip=True))
            if val is not None:
                price = val
                break
        if price is not None:
            break

    if price is None:
        og_price = soup.select_one("meta[property='og:price:amount']")
        if og_price and og_price.get("content"):
            price = clean_price(og_price["content"])

    if price is None:
        # Fallback: first ৳ price in price_scope excluding <del> text
        scope_text = " ".join(
            s for s in price_scope.stripped_strings
            if not (del_el and s in del_el.get_text(" ", strip=True))
        )
        price = clean_price(scope_text) or compare_at_price or 0.0

    if compare_at_price is not None and compare_at_price <= price:
        compare_at_price = None

    # Images from .product-gallery
    images: list[str] = []
    seen_imgs: set[str] = set()
    for img in soup.select(".product-gallery img, .aiz-carousel.product-gallery img"):
        src = extract_img_url(img)
        if src and src not in seen_imgs:
            seen_imgs.add(src)
            images.append(src)
    if not images:
        og_img = soup.select_one("meta[property='og:image']")
        if og_img and og_img.get("content"):
            images.append(urljoin(BASE_URL, og_img["content"].strip()))

    # Product video embed (optional)
    video_url: str | None = None
    video_el = soup.select_one("#tab_default_2 iframe[src], iframe[src*='youtube'], iframe[src*='youtu.be']")
    if video_el and video_el.get("src"):
        cand = video_el["src"].strip()
        if cand.startswith(("http://", "https://")):
            video_url = cand[:500]

    # Variants (sizes & colors) from form#option-choice-form
    sizes: list[str] = []
    colors: list[str] = []
    if form:
        for row in form.select(".row"):
            label_text = row.get_text(" ", strip=True).lower()
            inputs = row.select("input[type='radio']")
            if not inputs:
                continue
            vals = _dedupe_ci([(inp.get("value") or "").strip() for inp in inputs])
            if not vals:
                continue
            if "color" in label_text or any(inp.get("name") == "color" for inp in inputs):
                colors.extend(vals)
            elif "size" in label_text:
                sizes.extend(vals)
            else:
                if any(v.lower() in COLOR_WORDS for v in vals):
                    colors.extend(vals)
                else:
                    sizes.extend(vals)

    sizes = _dedupe_ci(sizes) or ["Free Size"]
    colors = _dedupe_ci(colors) or ["Assorted"]

    # Stock check
    in_stock = True
    qty_el = soup.select_one("#available-quantity")
    if qty_el:
        with contextlib.suppress(ValueError):
            in_stock = int(qty_el.get_text(strip=True)) > 0
    if "out of stock" in (price_scope.get_text(" ", strip=True).lower()):
        oos_btn = soup.select_one("button.out-of-stock:not(.d-none)")
        if oos_btn:
            in_stock = False

    # Description
    desc_el = soup.select_one("#tab_default_1 .aiz-editor-data, #tab_default_1")
    desc_text = maybe_rebrand(desc_el.get_text(" ", strip=True), rebrand) if desc_el else ""
    description_html = (
        sanitize_html(str(desc_el), rebrand=rebrand) if (desc_el and desc_text) else f"<p>{name_en}</p>"
    )
    short_desc = seo_description or (desc_text[:450] if desc_text else name_en)

    # Brand
    brand_name: str | None = None
    brand_link = soup.select_one("a[href*='/brand/']")
    if brand_link:
        brand_img = brand_link.select_one("img")
        brand_name = (
            brand_link.get_text(" ", strip=True)
            or (brand_img.get("alt", "").strip() if brand_img else "")
            or slug_from_url(brand_link.get("href") or "", "brand").replace("-", " ").title()
            or None
        )

    # Fallback category slugs from breadcrumbs if not already assigned via category crawl
    resolved_cats = list(category_slugs)
    if not resolved_cats:
        for a in soup.select(".breadcrumb a[href*='/category/'], a.text-reset[href*='/category/']"):
            c_slug = slug_from_url(a.get("href") or "", "category")
            if c_slug and c_slug not in INVALID_CATEGORY_SLUGS and c_slug not in resolved_cats:
                resolved_cats.append(c_slug)

    return {
        "slug": slug,
        "url": url,
        "name_en": name_en,
        "price": price,
        "compare_at_price": compare_at_price,
        "brand": brand_name,
        "categories": resolved_cats,
        "sizes": sizes,
        "colors": colors,
        "in_stock": in_stock,
        "images": images,
        "video_url": video_url,
        "short_description": short_desc[:500] if short_desc else None,
        "description_html": description_html,
        "seo_title": seo_title,
        "seo_description": seo_description,
    }


def parse_faq_html(html: str, rebrand: bool = True) -> list[dict[str, Any]]:
    """Parse numbered FAQ Q&As from brashopbd.com/faq into structured Faq records."""
    soup = BeautifulSoup(html, "lxml")
    candidates = soup.select("section.mb-4:not(.pt-4) .p-4.bg-white, section.mb-4:not(.pt-4)")
    body = max(candidates, key=lambda el: len(el.get_text(" ", strip=True)), default=None)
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


def parse_blog_index_html(html: str) -> list[dict[str, Any]]:
    """Extract blog post URLs, category names, and fallback titles/covers from /blog."""
    soup = BeautifulSoup(html, "lxml")
    entries: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for card in soup.select(".card, article, .aiz-card-box"):
        a = card.select_one("a[href*='/blog/']")
        if not a or not a.get("href"):
            continue
        url = urljoin(BASE_URL, a["href"].split("?")[0].split("#")[0])
        if url in seen_urls:
            continue
        seen_urls.add(url)
        img = card.select_one("img")
        cat_el = card.select_one(".opacity-50, .badge, .text-primary, .fs-12")
        cat_text = cat_el.get_text(" ", strip=True) if cat_el else ""
        # Filter out dates or numeric view counts
        if not cat_text or re.match(r"^\d", cat_text) or len(cat_text) > 40:
            cat_text = "Care & Hygiene"
        entries.append(
            {
                "url": url,
                "category": cat_text,
                "cover_url": extract_img_url(img),
            }
        )

    # Fallback if blog cards don't use .card/.article wrappers
    if not entries:
        for a in soup.select("a[href*='/blog/']"):
            if not a.get("href"):
                continue
            url = urljoin(BASE_URL, a["href"].split("?")[0].split("#")[0])
            if url not in seen_urls:
                seen_urls.add(url)
                entries.append({"url": url, "category": "Care & Hygiene", "cover_url": None})
    return entries


async def fetch_text_with_status(
    client: httpx.AsyncClient, url: str, sem: asyncio.Semaphore, retries: int = 3
) -> tuple[str | None, int | None, str | None]:
    """Fetch URL text and return (text, status_code, error_reason)."""
    last_status: int | None = None
    last_reason: str | None = None
    for attempt in range(retries):
        delay = 0.5 * (2**attempt)
        try:
            async with sem:
                resp = await client.get(url)
            last_status = resp.status_code
            if resp.status_code == 200:
                return resp.text, 200, None
            if resp.status_code == 404:
                return None, 404, "http_404"
            if resp.status_code == 429 or resp.status_code >= 500:
                last_reason = f"http_{resp.status_code}"
                retry_after = resp.headers.get("Retry-After")
                if retry_after:
                    with contextlib.suppress(ValueError):
                        delay = min(float(retry_after), 10.0)
            else:
                return None, resp.status_code, f"http_{resp.status_code}"
        except httpx.TimeoutException:
            last_status = None
            last_reason = "timeout"
        except Exception as exc:
            last_status = None
            last_reason = type(exc).__name__
        if attempt + 1 < retries:
            await asyncio.sleep(delay)
    return None, last_status, last_reason or "unknown_error"


async def fetch_text(
    client: httpx.AsyncClient, url: str, sem: asyncio.Semaphore, retries: int = 3
) -> str | None:
    text, _, _ = await fetch_text_with_status(client, url, sem, retries=retries)
    return text


async def post_home_section(
    client: httpx.AsyncClient,
    section: str,
    csrf: str | None,
    sem: asyncio.Semaphore,
) -> str | None:
    if not csrf:
        return None
    for attempt in range(2):
        try:
            async with sem:
                resp = await client.post(
                    f"{BASE_URL}/home/section/{section}",
                    data={"_token": csrf},
                    headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{BASE_URL}/"},
                )
            if resp.status_code == 200 and resp.text:
                return resp.text
        except Exception:
            pass
        await asyncio.sleep(0.4 * (attempt + 1))
    return None


async def download_image(
    client: httpx.AsyncClient,
    url: str,
    subdir: str,
    sem: asyncio.Semaphore,
    media_dir: Path | None = None,
    stats: dict[str, int] | None = None,
) -> str:
    """Download image into <media_dir>/<subdir>/ and return /media/scraped/... path."""
    if not url or url.startswith("/media/"):
        return url
    target_root = media_dir or MEDIA_DIR
    parsed = urlparse(url)
    ext = Path(parsed.path).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        ext = ".webp"
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    rel_dir = target_root / subdir
    rel_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{digest}{ext}"
    dest = rel_dir / filename
    public_path = f"/media/scraped/{subdir}/{filename}"
    if dest.exists() and dest.stat().st_size > 0:
        if stats is not None:
            stats["cached"] = stats.get("cached", 0) + 1
        return public_path

    for attempt in range(3):
        try:
            async with sem:
                resp = await client.get(url)
            if resp.status_code == 200 and resp.content:
                dest.write_bytes(resp.content)
                if stats is not None:
                    stats["downloaded"] = stats.get("downloaded", 0) + 1
                return public_path
        except Exception:
            pass
        await asyncio.sleep(0.4 * (attempt + 1))
    if stats is not None:
        stats["failed"] = stats.get("failed", 0) + 1
    return url  # fallback to original URL if download fails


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
    sem = asyncio.Semaphore(concurrency)

    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as client:
        print(f"[1/5] Fetching homepage, categories, and AJAX home sections: {BASE_URL}")
        home_html = await fetch_text(client, BASE_URL, sem)
        if not home_html:
            raise RuntimeError(f"Failed to fetch {BASE_URL}")
        home_data = parse_home_html(home_html, rebrand=rebrand)
        categories_map: dict[str, dict[str, Any]] = {c["slug"]: c for c in home_data["categories"]}
        banners = home_data["banners"]
        footer_about_html = home_data.get("about_us_html") or ""

        # Merge categories from /categories page as well
        cats_page_html = await fetch_text(client, f"{BASE_URL}/categories", sem)
        if cats_page_html:
            _merge_categories_from_soup(BeautifulSoup(cats_page_html, "lxml"), categories_map)

        # Fetch AJAX homepage sections (featured, best_selling, home_categories)
        csrf = extract_csrf_token(home_html)
        featured_html, best_html, home_cats_html = await asyncio.gather(
            post_home_section(client, "featured", csrf, sem),
            post_home_section(client, "best_selling", csrf, sem),
            post_home_section(client, "home_categories", csrf, sem),
        )
        featured_slugs: set[str] = set()
        if featured_html:
            for u in parse_category_page_html(featured_html, "featured")["product_urls"]:
                featured_slugs.add(slug_from_url(u, "product"))

        best_seller_rank: dict[str, int] = {}
        if best_html:
            best_urls = parse_category_page_html(best_html, "best_selling")["product_urls"]
            for idx, u in enumerate(best_urls, start=1):
                best_seller_rank[slug_from_url(u, "product")] = idx

        if home_cats_html:
            _merge_categories_from_soup(BeautifulSoup(home_cats_html, "lxml"), categories_map)

        categories = list(categories_map.values())
        print(
            f"      Found {len(categories)} categories, {len(banners)} hero banners, "
            f"{len(featured_slugs)} featured, {len(best_seller_rank)} best-selling."
        )

        # 2. Crawl all categories, /search pagination, and /sitemap.xml
        print("[2/5] Discovering products across categories, /search, and /sitemap.xml...")
        product_to_cats: dict[str, list[str]] = {}

        def _register_product(p_url: str, c_slug: str | None = None) -> None:
            cats_list = product_to_cats.setdefault(p_url, [])
            if c_slug and c_slug not in cats_list:
                cats_list.append(c_slug)

        for cat in categories:
            c_slug = cat["slug"]
            first_html = await fetch_text(client, cat["url"], sem)
            if not first_html:
                continue
            parsed = parse_category_page_html(first_html, c_slug)
            for p_url in parsed["product_urls"]:
                _register_product(p_url, c_slug)

            if parsed["max_page"] > 1:
                page_tasks = [
                    fetch_text(client, f"{cat['url']}?page={p}", sem)
                    for p in range(2, parsed["max_page"] + 1)
                ]
                pages_html = await asyncio.gather(*page_tasks)
                for p_html in pages_html:
                    if not p_html:
                        continue
                    p_parsed = parse_category_page_html(p_html, c_slug)
                    for p_url in p_parsed["product_urls"]:
                        _register_product(p_url, c_slug)

        # Also crawl /search pagination to catch any products outside top categories
        search_first = await fetch_text(client, f"{BASE_URL}/search", sem)
        if search_first:
            sp = parse_category_page_html(search_first, "search")
            for p_url in sp["product_urls"]:
                _register_product(p_url)
            if sp["max_page"] > 1:
                s_tasks = [
                    fetch_text(client, f"{BASE_URL}/search?page={p}", sem)
                    for p in range(2, sp["max_page"] + 1)
                ]
                for s_html in await asyncio.gather(*s_tasks):
                    if not s_html:
                        continue
                    for p_url in parse_category_page_html(s_html, "search")["product_urls"]:
                        _register_product(p_url)

        # Also union /sitemap.xml product URLs so zero live products are missed
        sitemap_xml = await fetch_text(client, f"{BASE_URL}/sitemap.xml", sem)
        if sitemap_xml:
            for p_url in parse_sitemap_products(sitemap_xml):
                _register_product(p_url)

        # Also include any URLs seen in home AJAX sections
        for sec_html in (featured_html, best_html, home_cats_html):
            if sec_html:
                for p_url in parse_category_page_html(sec_html, "home")["product_urls"]:
                    _register_product(p_url)

        all_product_urls = list(product_to_cats.keys())
        if limit is not None:
            all_product_urls = all_product_urls[:limit]
        print(f"      Discovered {len(product_to_cats)} unique products (scraping {len(all_product_urls)}).")

        # 3. Scrape product detail pages
        print("[3/5] Scraping product detail pages...")
        products: list[dict[str, Any]] = []
        failed_products: list[dict[str, Any]] = []

        async def _scrape_one(p_url: str) -> None:
            html, status_code, error_reason = await fetch_text_with_status(client, p_url, sem)
            if not html:
                failed_products.append(
                    {"url": p_url, "status_code": status_code, "reason": error_reason or "fetch_failed"}
                )
                return
            try:
                prod = parse_product_html(html, p_url, product_to_cats[p_url], rebrand=rebrand)
                prod["is_featured"] = prod["slug"] in featured_slugs
                prod["best_seller_rank"] = best_seller_rank.get(prod["slug"])
                products.append(prod)
            except Exception as exc:
                failed_products.append(
                    {"url": p_url, "status_code": 200, "reason": f"parse_error:{type(exc).__name__}"}
                )

        # Process in batches of 30 for clean progress logging
        for i in range(0, len(all_product_urls), 30):
            batch = all_product_urls[i : i + 30]
            await asyncio.gather(*[_scrape_one(u) for u in batch])
            print(f"      Products scraped: {min(i + 30, len(all_product_urls))}/{len(all_product_urls)}")

        # 4. Scrape brands, blogs, FAQs, and policy pages
        blogs: list[dict[str, Any]] = []
        pages: list[dict[str, Any]] = []
        faqs: list[dict[str, Any]] = []
        scraped_brands: dict[str, dict[str, Any]] = {}
        if not skip_content:
            print("[4/5] Scraping brands, blogs, FAQs, and policy pages...")
            brands_html = await fetch_text(client, f"{BASE_URL}/brands", sem)
            if brands_html:
                br_soup = BeautifulSoup(brands_html, "lxml")
                for a in br_soup.select("a[href*='/brand/']"):
                    href = a.get("href") or ""
                    b_slug = slug_from_url(href, "brand")
                    if not b_slug or b_slug in scraped_brands:
                        continue
                    img = a.select_one("img")
                    b_name = (
                        a.get_text(" ", strip=True)
                        or (img.get("alt") if img else "")
                        or b_slug.replace("-", " ").title()
                    )
                    scraped_brands[b_slug] = {
                        "slug": b_slug,
                        "name": b_name.strip()[:120],
                        "logo_url": extract_img_url(img),
                    }

            blog_index = await fetch_text(client, f"{BASE_URL}/blog", sem)
            if blog_index:
                blog_entries = parse_blog_index_html(blog_index)
                seen_blog_slugs: set[str] = set()
                for entry in blog_entries:
                    b_url = entry["url"]
                    b_html = await fetch_text(client, b_url, sem)
                    if not b_html:
                        continue
                    s = BeautifulSoup(b_html, "lxml")
                    title_el = s.select_one("h1, h2.fs-20")
                    body_el = s.select_one(
                        ".bs-w10-txt, .bs-w10-body, .aiz-editor-data, .card-body .mb-4, article"
                    )
                    cover_url = entry.get("cover_url")
                    if not cover_url:
                        for img in s.select(".bs-w10-card img, section img.img-fluid, section img"):
                            cand = extract_img_url(img)
                            if cand and not any(
                                skip in cand.lower() for skip in ("play.png", "app.png", "logo")
                            ):
                                cover_url = cand
                                break
                    b_slug = slug_from_url(b_url, "blog")
                    title = (
                        maybe_rebrand(title_el.get_text(" ", strip=True), rebrand)[:200]
                        if title_el
                        else b_slug
                    )
                    if not b_slug or set(b_slug) == {"-"} or b_slug in seen_blog_slugs:
                        b_slug = f"post-{hashlib.sha1(f'{b_url}|{title}'.encode()).hexdigest()[:8]}"
                    seen_blog_slugs.add(b_slug)
                    blogs.append(
                        {
                            "slug": b_slug,
                            "title": title,
                            "excerpt": maybe_rebrand(body_el.get_text(" ", strip=True), rebrand)[:300]
                            if body_el
                            else None,
                            "content_html": sanitize_html(str(body_el), rebrand=rebrand) if body_el else "",
                            "cover_url": cover_url,
                            "category": entry.get("category") or "Care & Hygiene",
                        }
                    )

            faq_html = await fetch_text(client, f"{BASE_URL}/faq", sem)
            if faq_html:
                faqs = parse_faq_html(faq_html, rebrand=rebrand)

            for p_slug, title_en, title_bn in POLICY_PAGES:
                p_html = await fetch_text(client, f"{BASE_URL}/{p_slug}", sem)
                content_en = ""
                if p_html:
                    s = BeautifulSoup(p_html, "lxml")
                    candidates = s.select(
                        "section.mb-4:not(.pt-4), .p-4.bg-white, section.mb-4 .container, main"
                    )
                    body = max(candidates, key=lambda el: len(el.get_text(" ", strip=True)), default=None)
                    content_en = sanitize_html(str(body), rebrand=rebrand) if body else ""
                elif p_slug == "about-us" and footer_about_html:
                    content_en = footer_about_html
                else:
                    continue
                pages.append(
                    {
                        "slug": p_slug,
                        "title_en": title_en,
                        "title_bn": title_bn,
                        "content_en": content_en,
                    }
                )

        # 5. Download images locally
        img_stats: dict[str, int] = {"downloaded": 0, "cached": 0, "failed": 0}
        if not skip_images:
            print(f"[5/5] Downloading images locally to {out_media_dir} ...")
            img_sem = asyncio.Semaphore(max(concurrency, 8))

            for b in banners:
                b["image_url"] = await download_image(
                    client, b["image_url"], "banners", img_sem, out_media_dir, img_stats
                )
                if b.get("image_mobile"):
                    b["image_mobile"] = await download_image(
                        client, b["image_mobile"], "banners", img_sem, out_media_dir, img_stats
                    )
            for c in categories:
                if c.get("image_url"):
                    c["image_url"] = await download_image(
                        client, c["image_url"], "categories", img_sem, out_media_dir, img_stats
                    )
            for bl in blogs:
                if bl.get("cover_url"):
                    bl["cover_url"] = await download_image(
                        client, bl["cover_url"], "blog", img_sem, out_media_dir, img_stats
                    )
            for br in scraped_brands.values():
                if br.get("logo_url"):
                    br["logo_url"] = await download_image(
                        client, br["logo_url"], "brands", img_sem, out_media_dir, img_stats
                    )

            async def _dl_product_imgs(prod: dict[str, Any]) -> None:
                if not prod["images"]:
                    return
                prod["images"] = list(
                    await asyncio.gather(
                        *[
                            download_image(client, u, "products", img_sem, out_media_dir, img_stats)
                            for u in prod["images"]
                        ]
                    )
                )

            for i in range(0, len(products), 20):
                await asyncio.gather(*[_dl_product_imgs(p) for p in products[i : i + 20]])
                print(f"      Product images processed: {min(i + 20, len(products))}/{len(products)}")

    # Merge brands from /brands and product pages
    for p in products:
        if p.get("brand"):
            b_slug = re.sub(r"[^a-z0-9]+", "-", p["brand"].lower()).strip("-")
            if b_slug and b_slug not in scraped_brands:
                scraped_brands[b_slug] = {"slug": b_slug, "name": p["brand"][:120], "logo_url": None}
    brands = list(scraped_brands.values())

    # Write JSON outputs (explicit UTF-8 for Bengali/৳ compatibility across OSes)
    (out_data_dir / "categories.json").write_text(
        json.dumps(categories, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "brands.json").write_text(
        json.dumps(brands, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "products.json").write_text(
        json.dumps(products, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "banners.json").write_text(
        json.dumps(banners, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "blogs.json").write_text(
        json.dumps(blogs, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "pages.json").write_text(
        json.dumps(pages, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "faqs.json").write_text(
        json.dumps(faqs, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (out_data_dir / "failed_products.json").write_text(
        json.dumps(failed_products, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    failed_reasons: dict[str, int] = {}
    for item in failed_products:
        reason = item.get("reason") or "unknown"
        failed_reasons[reason] = failed_reasons.get(reason, 0) + 1

    report = {
        "categories": len(categories),
        "brands": len(brands),
        "products": len(products),
        "failed_products": len(failed_products),
        "failed_reasons": failed_reasons,
        "featured_products": sum(1 for p in products if p.get("is_featured")),
        "best_selling_products": sum(1 for p in products if p.get("best_seller_rank")),
        "banners": len(banners),
        "blogs": len(blogs),
        "faqs": len(faqs),
        "pages": len(pages),
        "images": img_stats,
    }
    (out_data_dir / "scrape_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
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
