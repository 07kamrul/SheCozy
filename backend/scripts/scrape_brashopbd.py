"""Async scraper for brashopbd.com -> backend/data/scraped/*.json + backend/media/scraped/.

Usage:
    cd backend
    .venv/bin/python -m scripts.scrape_brashopbd [--limit N] [--concurrency 6] [--skip-images] [--skip-content]
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

import httpx
import nh3
from bs4 import BeautifulSoup, Tag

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
# Images must land where the API serves /media from (SC_MEDIA_ROOT on the server).
MEDIA_DIR = Path(os.environ.get("SC_MEDIA_ROOT") or BACKEND_DIR / "media") / "scraped"

ALLOWED_HTML_TAGS = {
    "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "table", "thead", "tbody",
    "tr", "th", "td", "blockquote", "span", "div", "a",
}

PRICE_RE = re.compile(r"৳\s*([\d,]+(?:\.\d{1,2})?)")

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
    text = re.sub(r"https?://(?:www\.)?brashopbd\.com", "https://shecozy.com.bd", text, flags=re.I)
    text = re.sub(r"\bbrashopbd\.com\b", "shecozy.com.bd", text, flags=re.I)
    text = re.sub(r"\bBra\s*Shop\s*BD\b", "SheCozy", text, flags=re.I)
    text = re.sub(r"\bBra\s*Shop\b", "SheCozy", text, flags=re.I)
    text = re.sub(r"\bBraShop\b", "SheCozy", text, flags=re.I)
    return text


def sanitize_html(html: str, rebrand: bool = True) -> str:
    if not html:
        return ""
    cleaned = nh3.clean(html, tags=ALLOWED_HTML_TAGS)
    return rebrand_text(cleaned) if rebrand else cleaned


def extract_img_url(img: Tag | None) -> str | None:
    if img is None:
        return None
    for attr in ("data-src", "src"):
        val = (img.get(attr) or "").strip()
        if not val or val.startswith("data:") or "placeholder" in val.lower():
            continue
        return urljoin(BASE_URL, val)
    return None


def parse_home_html(html: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")

    # Hero banners: all slides inside .home-banner-area
    banners: list[dict[str, Any]] = []
    seen_banners: set[str] = set()
    banner_area = soup.select_one(".home-banner-area")
    if banner_area:
        for img in banner_area.select("img"):
            src = extract_img_url(img)
            if not src or src in seen_banners:
                continue
            alt = (img.get("alt") or "").strip()
            if any(k in alt.lower() for k in ("icon",)):
                continue
            seen_banners.add(src)
            link_tag = img.find_parent("a")
            href = link_tag.get("href") if link_tag else None
            if href and href.startswith(BASE_URL):
                href = urlparse(href).path
            banners.append(
                {
                    "title": rebrand_text(alt)[:120] or f"Banner {len(banners) + 1}",
                    "image_url": src,
                    "link_url": href or "/",
                    "sort_order": len(banners),
                }
            )
            if len(banners) >= 10:
                break

    # Categories from all links to /category/
    categories: dict[str, dict[str, Any]] = {}
    for a in soup.select("a[href*='/category/']"):
        href = a.get("href") or ""
        slug = slug_from_url(href, "category")
        if not slug:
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
                "url": urljoin(BASE_URL, f"/category/{slug}"),
                "image_url": img_url,
                "parent_slug": "all-type-bra" if slug in BRA_SUBCATEGORY_SLUGS else None,
            }
        else:
            if not existing["image_url"] and img_url:
                existing["image_url"] = img_url
            if len(name) > len(existing["name_en"]) and len(name) <= 60:
                existing["name_en"] = name

    # Ensure parent "all-type-bra" exists if any bra subcategory exists
    if any(c["parent_slug"] == "all-type-bra" for c in categories.values()):
        categories.setdefault(
            "all-type-bra",
            {
                "slug": "all-type-bra",
                "name_en": "All Type Bra",
                "url": urljoin(BASE_URL, "/category/all-type-bra"),
                "image_url": None,
                "parent_slug": None,
            },
        )

    return {
        "banners": banners,
        "categories": list(categories.values()),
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


def parse_product_html(html: str, url: str, category_slugs: list[str]) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    slug = slug_from_url(url, "product")

    h1 = soup.select_one("h1")
    name_en = (h1.get_text(" ", strip=True) if h1 else slug.replace("-", " ").title())[:200]

    # SEO metadata
    title_tag = soup.select_one("title")
    seo_title = rebrand_text(title_tag.get_text(" ", strip=True))[:160] if title_tag else name_en[:160]
    meta_desc = soup.select_one("meta[name='description']")
    seo_description = (
        rebrand_text((meta_desc.get("content") or "").strip())[:320] if meta_desc else None
    )

    # Price: search inside the main product info container (closest container to h1 or option-choice-form)
    form = soup.select_one("form#option-choice-form")
    price_scope = form.parent if form and form.parent else soup
    price: float | None = None
    compare_at_price: float | None = None

    # Active eCommerce puts sale price in strong.h2.text-primary and original in del.opacity-60
    del_el = price_scope.select_one("del")
    if del_el:
        compare_at_price = clean_price(del_el.get_text(" ", strip=True))

    for sel in ("strong.h2", ".h2.fw-600.text-primary", ".text-primary strong", ".fs-20.fw-600"):
        el = price_scope.select_one(sel)
        if el:
            val = clean_price(el.get_text(" ", strip=True))
            if val is not None:
                price = val
                break

    if price is None:
        # Fallback: first ৳ price in page
        price = clean_price(price_scope.get_text(" ", strip=True)) or 0.0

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

    # Variants (sizes & colors) from form#option-choice-form
    sizes: list[str] = []
    colors: list[str] = []
    if form:
        for row in form.select(".row"):
            label_text = row.get_text(" ", strip=True).lower()
            inputs = row.select("input[type='radio']")
            if not inputs:
                continue
            vals = []
            for inp in inputs:
                v = (inp.get("value") or "").strip()
                if v and v not in vals:
                    vals.append(v)
            if not vals:
                continue
            if "color" in label_text or any(inp.get("name") == "color" for inp in inputs):
                colors.extend(v for v in vals if v not in colors)
            elif "size" in label_text:
                sizes.extend(v for v in vals if v not in sizes)
            else:
                # Heuristic: if values look like colors, put in colors; else sizes
                color_words = {"black", "white", "red", "pink", "blue", "skin", "nude", "purple", "green", "maroon", "grey", "gray", "beige", "navy", "yellow", "brown"}
                if any(v.lower() in color_words for v in vals):
                    colors.extend(v for v in vals if v not in colors)
                else:
                    sizes.extend(v for v in vals if v not in sizes)

    if not sizes:
        sizes = ["Free Size"]
    if not colors:
        colors = ["Assorted"]

    # Stock check
    in_stock = True
    qty_el = soup.select_one("#available-quantity")
    if qty_el:
        try:
            in_stock = int(qty_el.get_text(strip=True)) > 0
        except ValueError:
            pass
    if "out of stock" in (price_scope.get_text(" ", strip=True).lower()):
        # Only mark out of stock if button says out of stock
        oos_btn = soup.select_one("button.out-of-stock:not(.d-none)")
        if oos_btn:
            in_stock = False

    # Description
    desc_el = soup.select_one("#tab_default_1")
    description_html = sanitize_html(str(desc_el)) if desc_el else f"<p>{name_en}</p>"
    short_desc = seo_description or (
        rebrand_text(desc_el.get_text(" ", strip=True))[:450] if desc_el else name_en
    )

    # Brand
    brand_name: str | None = None
    brand_link = soup.select_one("a[href*='/brand/']")
    if brand_link:
        brand_name = brand_link.get_text(" ", strip=True) or None

    return {
        "slug": slug,
        "url": url,
        "name_en": name_en,
        "price": price,
        "compare_at_price": compare_at_price,
        "brand": brand_name,
        "categories": category_slugs,
        "sizes": sizes,
        "colors": colors,
        "in_stock": in_stock,
        "images": images,
        "short_description": short_desc[:500] if short_desc else None,
        "description_html": description_html,
        "seo_title": seo_title,
        "seo_description": seo_description,
    }


async def fetch_text(client: httpx.AsyncClient, url: str, sem: asyncio.Semaphore, retries: int = 3) -> str | None:
    for attempt in range(retries):
        try:
            async with sem:
                resp = await client.get(url)
            if resp.status_code == 200:
                return resp.text
            if resp.status_code == 404:
                return None
        except Exception:
            pass
        await asyncio.sleep(0.5 * (attempt + 1))
    return None


async def download_image(
    client: httpx.AsyncClient,
    url: str,
    subdir: str,
    sem: asyncio.Semaphore,
) -> str:
    """Download image into backend/media/scraped/<subdir>/ and return /media/scraped/... path."""
    if not url or url.startswith("/media/"):
        return url
    parsed = urlparse(url)
    ext = Path(parsed.path).suffix.lower()
    if ext not in {".webp", ".jpg", ".jpeg", ".png", ".gif"}:
        ext = ".webp"
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    rel_dir = MEDIA_DIR / subdir
    rel_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{digest}{ext}"
    dest = rel_dir / filename
    public_path = f"/media/scraped/{subdir}/{filename}"
    if dest.exists() and dest.stat().st_size > 0:
        return public_path

    for attempt in range(3):
        try:
            async with sem:
                resp = await client.get(url)
            if resp.status_code == 200 and resp.content:
                dest.write_bytes(resp.content)
                return public_path
        except Exception:
            pass
        await asyncio.sleep(0.4 * (attempt + 1))
    return url  # fallback to original URL if download fails


async def scrape_all(limit: int | None, concurrency: int, skip_images: bool, skip_content: bool) -> dict[str, Any]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(concurrency)

    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True, timeout=25.0) as client:
        print(f"[1/5] Fetching homepage: {BASE_URL}")
        home_html = await fetch_text(client, BASE_URL, sem)
        if not home_html:
            raise RuntimeError(f"Failed to fetch {BASE_URL}")
        home_data = parse_home_html(home_html)
        categories = home_data["categories"]
        banners = home_data["banners"]
        print(f"      Found {len(categories)} categories, {len(banners)} hero banners.")

        # 2. Crawl all categories & pagination
        print("[2/5] Crawling category pages...")
        product_to_cats: dict[str, list[str]] = {}
        for cat in categories:
            c_slug = cat["slug"]
            first_html = await fetch_text(client, cat["url"], sem)
            if not first_html:
                continue
            parsed = parse_category_page_html(first_html, c_slug)
            for p_url in parsed["product_urls"]:
                product_to_cats.setdefault(p_url, [])
                if c_slug not in product_to_cats[p_url]:
                    product_to_cats[p_url].append(c_slug)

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
                        product_to_cats.setdefault(p_url, [])
                        if c_slug not in product_to_cats[p_url]:
                            product_to_cats[p_url].append(c_slug)

        all_product_urls = list(product_to_cats.keys())
        if limit is not None:
            all_product_urls = all_product_urls[:limit]
        print(f"      Discovered {len(product_to_cats)} unique products (scraping {len(all_product_urls)}).")

        # 3. Scrape product detail pages
        print("[3/5] Scraping product detail pages...")
        products: list[dict[str, Any]] = []
        failed_products: list[str] = []

        async def _scrape_one(p_url: str) -> None:
            html = await fetch_text(client, p_url, sem)
            if not html:
                failed_products.append(p_url)
                return
            try:
                prod = parse_product_html(html, p_url, product_to_cats[p_url])
                products.append(prod)
            except Exception:
                failed_products.append(p_url)

        # Process in batches of 30 for clean progress logging
        for i in range(0, len(all_product_urls), 30):
            batch = all_product_urls[i : i + 30]
            await asyncio.gather(*[_scrape_one(u) for u in batch])
            print(f"      Products scraped: {min(i + 30, len(all_product_urls))}/{len(all_product_urls)}")

        # 4. Scrape blogs, policy pages, and brands
        blogs: list[dict[str, Any]] = []
        pages: list[dict[str, Any]] = []
        scraped_brands: dict[str, dict[str, Any]] = {}
        if not skip_content:
            print("[4/5] Scraping brands, blogs, and policy pages...")
            brands_html = await fetch_text(client, f"{BASE_URL}/brands", sem)
            if brands_html:
                br_soup = BeautifulSoup(brands_html, "lxml")
                for a in br_soup.select("a[href*='/brand/']"):
                    href = a.get("href") or ""
                    b_slug = slug_from_url(href, "brand")
                    if not b_slug or b_slug in scraped_brands:
                        continue
                    img = a.select_one("img")
                    b_name = a.get_text(" ", strip=True) or (img.get("alt") if img else "") or b_slug.replace("-", " ").title()
                    scraped_brands[b_slug] = {
                        "slug": b_slug,
                        "name": b_name.strip()[:120],
                        "logo_url": extract_img_url(img),
                    }

            blog_index = await fetch_text(client, f"{BASE_URL}/blog", sem)
            if blog_index:
                bsoup = BeautifulSoup(blog_index, "lxml")
                blog_urls = sorted(
                    {
                        urljoin(BASE_URL, a["href"])
                        for a in bsoup.select("a[href*='/blog/']")
                        if a.get("href")
                    }
                )
                for b_url in blog_urls:
                    b_html = await fetch_text(client, b_url, sem)
                    if not b_html:
                        continue
                    s = BeautifulSoup(b_html, "lxml")
                    title_el = s.select_one("h1, h2.fs-20")
                    body_el = s.select_one(".bs-w10-txt, .bs-w10-body, .aiz-editor-data, .card-body .mb-4, article")
                    cover_url = None
                    for img in s.select(".bs-w10-card img, section img.img-fluid, section img"):
                        cand = extract_img_url(img)
                        if cand and not any(skip in cand.lower() for skip in ("play.png", "app.png", "logo")):
                            cover_url = cand
                            break
                    b_slug = slug_from_url(b_url, "blog")
                    if not b_slug or set(b_slug) == {"-"}:
                        b_slug = f"post-{hashlib.sha1(b_url.encode()).hexdigest()[:8]}"
                    blogs.append(
                        {
                            "slug": b_slug,
                            "title": rebrand_text(title_el.get_text(" ", strip=True))[:200]
                            if title_el
                            else b_slug,
                            "excerpt": rebrand_text(body_el.get_text(" ", strip=True))[:300]
                            if body_el
                            else None,
                            "content_html": sanitize_html(str(body_el)) if body_el else "",
                            "cover_url": cover_url,
                            "category": "Care & Hygiene",
                        }
                    )

            for p_slug, title_en, title_bn in POLICY_PAGES:
                p_html = await fetch_text(client, f"{BASE_URL}/{p_slug}", sem)
                if not p_html:
                    continue
                s = BeautifulSoup(p_html, "lxml")
                # Pick the section.mb-4 with the largest content (skipping breadcrumb header)
                candidates = s.select("section.mb-4:not(.pt-4), .p-4.bg-white, section.mb-4 .container, main")
                body = max(candidates, key=lambda el: len(el.get_text(" ", strip=True)), default=None)
                pages.append(
                    {
                        "slug": p_slug,
                        "title_en": title_en,
                        "title_bn": title_bn,
                        "content_en": sanitize_html(str(body)) if body else "",
                    }
                )

        # 5. Download images locally
        if not skip_images:
            print("[5/5] Downloading images locally to backend/media/scraped/ ...")
            img_sem = asyncio.Semaphore(max(concurrency, 8))

            for b in banners:
                b["image_url"] = await download_image(client, b["image_url"], "banners", img_sem)
            for c in categories:
                if c.get("image_url"):
                    c["image_url"] = await download_image(client, c["image_url"], "categories", img_sem)
            for bl in blogs:
                if bl.get("cover_url"):
                    bl["cover_url"] = await download_image(client, bl["cover_url"], "blog", img_sem)
            for br in scraped_brands.values():
                if br.get("logo_url"):
                    br["logo_url"] = await download_image(client, br["logo_url"], "brands", img_sem)

            async def _dl_product_imgs(prod: dict[str, Any]) -> None:
                if not prod["images"]:
                    return
                prod["images"] = list(
                    await asyncio.gather(
                        *[download_image(client, u, "products", img_sem) for u in prod["images"]]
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

    # Write JSON outputs
    (DATA_DIR / "categories.json").write_text(json.dumps(categories, indent=2, ensure_ascii=False))
    (DATA_DIR / "brands.json").write_text(json.dumps(brands, indent=2, ensure_ascii=False))
    (DATA_DIR / "products.json").write_text(json.dumps(products, indent=2, ensure_ascii=False))
    (DATA_DIR / "banners.json").write_text(json.dumps(banners, indent=2, ensure_ascii=False))
    (DATA_DIR / "blogs.json").write_text(json.dumps(blogs, indent=2, ensure_ascii=False))
    (DATA_DIR / "pages.json").write_text(json.dumps(pages, indent=2, ensure_ascii=False))

    report = {
        "categories": len(categories),
        "brands": len(brands),
        "products": len(products),
        "failed_products": len(failed_products),
        "banners": len(banners),
        "blogs": len(blogs),
        "pages": len(pages),
    }
    (DATA_DIR / "scrape_report.json").write_text(json.dumps(report, indent=2))
    print("Scrape complete:", report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape brashopbd.com catalog and content.")
    parser.add_argument("--limit", type=int, default=None, help="Limit number of products to scrape.")
    parser.add_argument("--concurrency", type=int, default=6, help="Max concurrent HTTP requests.")
    parser.add_argument("--skip-images", action="store_true", help="Skip downloading images locally.")
    parser.add_argument("--skip-content", action="store_true", help="Skip blogs and policy pages.")
    args = parser.parse_args()
    asyncio.run(scrape_all(args.limit, args.concurrency, args.skip_images, args.skip_content))


if __name__ == "__main__":
    main()
