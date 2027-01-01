"""Read one product page of the source shop."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag

from scripts.scrape_source import BASE_URL, COLOR_WORDS, INVALID_CATEGORY_SLUGS
from scripts.scrape_text import (
    attr_text,
    clean_price,
    extract_img_url,
    maybe_rebrand,
    sanitize_html,
    slug_from_url,
    text_of,
)

# Active eCommerce, the software of the source shop, shows the current price in one of these, best one first.
PRICE_SELECTORS = (
    "strong.h4.text-primary",
    "strong.h4",
    "strong.h2",
    ".h2.fw-600.text-primary",
    ".h4.fw-600.text-primary",
    "strong.text-primary",
    ".text-primary strong",
    ".fs-20.fw-600",
)


def parse_product_html(
    html: str, url: str, category_slugs: list[str], rebrand: bool = True
) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    slug = slug_from_url(url, "product")
    heading = soup.select_one("h1")
    name_en = (text_of(heading) if heading else slug.replace("-", " ").title())[:200]
    form = soup.select_one("form#option-choice-form")
    # The main product info. Prices elsewhere on the page belong to other products.
    info = form.parent if form and form.parent else soup
    price, compare_at_price = _prices(soup, info)
    sizes, colors = _options(form)
    seo_title, seo_description = _seo_texts(soup, name_en, rebrand)
    categories = list(category_slugs) or _breadcrumb_categories(soup)
    brand = _brand_name(soup)
    description, description_html = _description(
        soup, name_en, rebrand, categories=categories, sizes=sizes, colors=colors, brand=brand
    )
    return {
        "slug": slug,
        "url": url,
        "name_en": name_en,
        "price": price,
        "compare_at_price": compare_at_price,
        "brand": brand,
        "categories": categories,
        "sizes": sizes,
        "colors": colors,
        "in_stock": _is_in_stock(soup, info),
        "images": _gallery(soup),
        "video_url": _video_url(soup),
        "short_description": (seo_description or description[:450] or name_en)[:500] or None,
        "description_html": description_html,
        "seo_title": seo_title,
        "seo_description": seo_description,
    }


def _seo_texts(soup: BeautifulSoup, name_en: str, rebrand: bool) -> tuple[str, str | None]:
    title = soup.select_one("title")
    description = attr_text(soup.select_one("meta[name='description']"), "content").strip()
    return (
        (maybe_rebrand(text_of(title), rebrand) if title else name_en)[:160],
        maybe_rebrand(description, rebrand)[:320] or None,
    )


def _prices(soup: BeautifulSoup, info: Tag) -> tuple[float, float | None]:
    """The price to pay, and the crossed-out price if that is higher."""
    crossed_out = text_of(info.select_one("del"))
    compare_at_price = clean_price(crossed_out)
    price = _highlighted_price(info)
    if price is None:
        price = clean_price(attr_text(soup.select_one("meta[property='og:price:amount']"), "content"))
    if price is None:
        other_text = " ".join(text for text in info.stripped_strings if text not in crossed_out)
        price = clean_price(other_text) or compare_at_price or 0.0
    has_discount = compare_at_price is not None and compare_at_price > price
    return price, compare_at_price if has_discount else None


def _highlighted_price(info: Tag) -> float | None:
    for selector in PRICE_SELECTORS:
        for element in info.select(selector):
            price = clean_price(text_of(element))
            if price is not None and element.find_parent("del") is None:
                return price
    return None


def _gallery(soup: BeautifulSoup) -> list[str]:
    """The pictures of the product; without any, the one meant for social media."""
    gallery = soup.select(".product-gallery img, .aiz-carousel.product-gallery img")
    images = [url for url in map(extract_img_url, gallery) if url]
    if images:
        return list(dict.fromkeys(images))
    social = attr_text(soup.select_one("meta[property='og:image']"), "content")
    return [urljoin(BASE_URL, social.strip())] if social else []


def _video_url(soup: BeautifulSoup) -> str | None:
    frame = soup.select_one("#tab_default_2 iframe[src], iframe[src*='youtube'], iframe[src*='youtu.be']")
    url = attr_text(frame, "src").strip()
    return url[:500] if url.startswith(("http://", "https://")) else None


def _options(form: Tag | None) -> tuple[list[str], list[str]]:
    """The sizes and colours to choose from."""
    sizes: list[str] = []
    colors: list[str] = []
    for row in form.select(".row") if form else []:
        choices = row.select("input[type='radio']")
        values = _dedupe_ci([attr_text(choice, "value") for choice in choices])
        if _is_color_row(row, choices, values):
            colors.extend(values)
        else:
            sizes.extend(values)
    return _dedupe_ci(sizes) or ["Free Size"], _dedupe_ci(colors) or ["Assorted"]


def _is_color_row(row: Tag, choices: list[Tag], values: list[str]) -> bool:
    label = text_of(row).lower()
    if "color" in label or any(attr_text(choice, "name") == "color" for choice in choices):
        return True
    return "size" not in label and any(value.lower() in COLOR_WORDS for value in values)


def _dedupe_ci(values: list[str]) -> list[str]:
    """Without blanks and repeats. "Red" and "red" are the same; the first spelling stays."""
    unique: dict[str, str] = {}
    for value in values:
        clean = value.strip()
        if clean:
            unique.setdefault(clean.lower(), clean)
    return list(unique.values())


def _is_in_stock(soup: BeautifulSoup, info: Tag) -> bool:
    is_sold_out = "out of stock" in text_of(info).lower()
    if is_sold_out and soup.select_one("button.out-of-stock:not(.d-none)"):
        return False
    quantity = soup.select_one("#available-quantity")
    try:
        return quantity is None or int(quantity.get_text(strip=True)) > 0
    except ValueError:  # words such as "In stock"
        return True


def parse_product_bn_title(html: str) -> str | None:
    """Extract the Bangla product H1 when a product page is fetched under the `bd` locale."""
    soup = BeautifulSoup(html, "lxml")
    heading = soup.select_one("h1")
    title = text_of(heading)[:200] if heading else ""
    if not title:
        return None
    # Return only if it contains at least one Bengali Unicode character (U+0980..U+09FF).
    return title if any("\u0980" <= ch <= "\u09ff" for ch in title) else None


def _jsonld_description(soup: BeautifulSoup) -> str:
    for script in soup.select("script[type='application/ld+json']"):
        raw = script.string or script.get_text()
        if not raw:
            continue
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            continue
        nodes = payload if isinstance(payload, list) else [payload]
        for node in nodes:
            if isinstance(node, dict) and node.get("@type") == "Product":
                desc = str(node.get("description") or "").strip()
                if desc:
                    return desc
    return ""


def build_fallback_description_html(
    name_en: str,
    *,
    categories: list[str] | None = None,
    sizes: list[str] | None = None,
    colors: list[str] | None = None,
    brand: str | None = None,
) -> str:
    """Structured product description when the source listing has an empty #tab_default_1."""
    cat_labels = [c.replace("-", " ").title() for c in (categories or []) if c]
    parts = [
        f"<p><strong>{name_en}</strong> — designed for everyday comfort, gentle support, "
        "and a smooth fit.</p>",
        "<ul>",
    ]
    if cat_labels:
        parts.append(f"<li><strong>Category:</strong> {', '.join(cat_labels)}</li>")
    if brand:
        parts.append(f"<li><strong>Brand:</strong> {brand}</li>")
    if sizes:
        parts.append(f"<li><strong>Available Sizes:</strong> {', '.join(sizes)}</li>")
    if colors:
        parts.append(f"<li><strong>Available Colors:</strong> {', '.join(colors)}</li>")
    parts.append(
        "<li><strong>Packaging:</strong> 100% discreet, confidential plain-box delivery "
        "across Bangladesh.</li>"
    )
    parts.append(
        "<li><strong>Care Instructions:</strong> Hand wash gently in cold water with mild "
        "detergent; line dry in shade.</li>"
    )
    parts.append("</ul>")
    return sanitize_html("".join(parts), rebrand=False)


def _description(
    soup: BeautifulSoup,
    name_en: str,
    rebrand: bool,
    *,
    categories: list[str] | None = None,
    sizes: list[str] | None = None,
    colors: list[str] | None = None,
    brand: str | None = None,
) -> tuple[str, str]:
    """The description as text and as safe HTML, checking .bs-desc-sandbox, #tab_default_1, and JSON-LD."""
    tab = soup.select_one(
        "#tab_default_1 .bs-desc-sandbox, #tab_default_1 .aiz-editor-data, #tab_default_1"
    )
    text = maybe_rebrand(text_of(tab), rebrand)
    if text and text.lower() != name_en.strip().lower():
        return text, sanitize_html(str(tab), rebrand=rebrand)

    ld_desc = maybe_rebrand(_jsonld_description(soup), rebrand)
    if ld_desc and ld_desc.lower() != name_en.strip().lower():
        return ld_desc, sanitize_html(f"<p>{ld_desc}</p>", rebrand=rebrand)

    meta_desc = maybe_rebrand(
        attr_text(soup.select_one("meta[name='description']"), "content").strip(), rebrand
    )
    if meta_desc and meta_desc.lower() != name_en.strip().lower() and len(meta_desc) > len(name_en) + 15:
        return meta_desc, sanitize_html(f"<p>{meta_desc}</p>", rebrand=rebrand)

    fallback_html = build_fallback_description_html(
        name_en, categories=categories, sizes=sizes, colors=colors, brand=brand
    )
    return name_en, fallback_html


def _brand_name(soup: BeautifulSoup) -> str | None:
    link = soup.select_one("a[href*='/brand/']")
    if link is None:
        return None
    return (
        text_of(link)
        or attr_text(link.select_one("img"), "alt").strip()
        or slug_from_url(attr_text(link, "href"), "brand").replace("-", " ").title()
        or None
    )


def _breadcrumb_categories(soup: BeautifulSoup) -> list[str]:
    """Where the page itself says the product belongs, for a product that no category page lists."""
    links = soup.select(".breadcrumb a[href*='/category/'], a.text-reset[href*='/category/']")
    slugs = [slug_from_url(attr_text(link, "href"), "category") for link in links]
    return list(dict.fromkeys(slug for slug in slugs if slug not in INVALID_CATEGORY_SLUGS))
