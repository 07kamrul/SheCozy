"""Unit tests for the brashopbd.com scraper parsers and idempotent DB importer."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx

from scripts.scrape_brashopbd import (
    clean_price,
    download_image,
    extract_csrf_token,
    fetch_text_with_status,
    parse_blog_index_html,
    parse_category_page_html,
    parse_faq_html,
    parse_home_html,
    parse_product_html,
    parse_sitemap_products,
    rebrand_text,
)


def test_clean_price_and_rebrand():
    assert clean_price("৳1,250 /Pcs") == 1250.0
    assert clean_price("৳650") == 650.0
    assert clean_price("No price") is None
    assert rebrand_text("Welcome to BraShop BD at https://brashopbd.com (+8809638-078908)") == (
        "Welcome to SheCozy at https://shecozy.com.bd (+880 1700-000000)"
    )


def test_parse_home_html_separates_responsive_banners_and_excludes_category_tiles():
    html = """
    <html>
      <head><meta name="csrf-token" content="tok123" /></head>
      <body>
        <div class="home-banner-area">
          <div class="aiz-carousel d-none d-lg-block">
            <a href="#">
              <img data-src="https://brashopbd.com/public/uploads/all/desk1.jpg" alt="Bra Shop" />
            </a>
          </div>
          <div class="aiz-carousel d-block d-lg-none">
            <a href="#">
              <img data-src="https://brashopbd.com/public/uploads/all/mob1.png" alt="Bra Shop" />
            </a>
          </div>
          <a href="https://brashopbd.com/category/padded-bra" class="d-block text-center p-2">
            <img data-src="https://brashopbd.com/public/uploads/all/cat_icon.webp" alt="Padded Bra" />
          </a>
        </div>
        <nav>
          <a href="https://brashopbd.com/category/padded-bra">Padded Bra</a>
          <a href="https://brashopbd.com/category/panty">Panty</a>
          <a href="https://brashopbd.com/category/nav-element-list">Bogus</a>
        </nav>
        <section class="footer-widget">
          <div class="col-lg-4">
            About Us Bra Shop is a trusted online lingerie store in Dhaka, Bangladesh daily.
          </div>
        </section>
      </body>
    </html>
    """
    assert extract_csrf_token(html) == "tok123"
    res = parse_home_html(html)
    assert len(res["banners"]) == 1
    assert res["banners"][0]["image_url"].endswith("/desk1.jpg")
    assert res["banners"][0]["image_mobile"].endswith("/mob1.png")
    assert res["banners"][0]["link_url"] == "/shop"
    assert res["banners"][0]["title"] == "SheCozy"

    slugs = {c["slug"] for c in res["categories"]}
    assert "nav-element-list" not in slugs
    assert {"padded-bra", "panty", "all-type-bra"} <= slugs
    padded = next(c for c in res["categories"] if c["slug"] == "padded-bra")
    assert padded["parent_slug"] == "all-type-bra"
    assert padded["name_bn"] == "প্যাডেড ব্রা"
    assert "SheCozy" in res["about_us_html"]


def test_parse_category_page_html_and_sitemap():
    html = """
    <div class="aiz-card-box"><a href="https://brashopbd.com/product/bra-a">Bra A</a></div>
    <div class="aiz-card-box"><a href="https://brashopbd.com/product/bra-b?ref=1">Bra B</a></div>
    <ul class="pagination">
      <li><a href="https://brashopbd.com/category/padded-bra?page=2">2</a></li>
      <li><a href="https://brashopbd.com/category/padded-bra?page=5">5</a></li>
    </ul>
    """
    res = parse_category_page_html(html, "padded-bra")
    assert res["product_urls"] == [
        "https://brashopbd.com/product/bra-a",
        "https://brashopbd.com/product/bra-b",
    ]
    assert res["max_page"] == 5

    xml = """
    <urlset>
      <url><loc>https://brashopbd.com/category/panty</loc></url>
      <url><loc>https://brashopbd.com/product/bra-a</loc></url>
      <url><loc>https://brashopbd.com/product/bra-c</loc></url>
    </urlset>
    """
    assert parse_sitemap_products(xml) == [
        "https://brashopbd.com/product/bra-a",
        "https://brashopbd.com/product/bra-c",
    ]


def test_parse_product_html_handles_h4_discounted_price_and_video():
    html = """
    <html>
      <head>
        <title>Full Sleeve Bodystocking | BraShop BD</title>
        <meta name="description" content="Buy at brashopbd.com" />
        <meta property="og:price:amount" content="৳893" />
      </head>
      <body>
        <div class="product-gallery">
          <img data-src="https://brashopbd.com/public/uploads/all/img1.webp" />
          <img src="https://brashopbd.com/public/uploads/all/img2.webp" />
        </div>
        <div class="text-left">
          <h1>Full Sleeve Bodystocking</h1>
          <div class="fs-20 opacity-60"><del>৳1,050 /Pcs</del></div>
          <strong class="h4 fw-600 text-primary mb-0">৳893</strong>
          <form id="option-choice-form">
            <div class="row">
              <div>Size:</div>
              <input type="radio" name="attribute_id_2" value="34" />
              <input type="radio" name="attribute_id_2" value="36" />
              <input type="radio" name="attribute_id_2" value="34" />
            </div>
            <div class="row">
              <div>Color:</div>
              <input type="radio" name="attribute_id_8" value="Black" />
              <input type="radio" name="attribute_id_8" value="black" />
              <input type="radio" name="attribute_id_8" value="Skin" />
            </div>
          </form>
        </div>
        <div id="tab_default_1"><p>Soft fabric from BraShop BD.</p><script>alert(1)</script></div>
        <div id="tab_default_2"><iframe src="https://www.youtube.com/embed/abc123"></iframe></div>
      </body>
    </html>
    """
    prod = parse_product_html(html, "https://brashopbd.com/product/full-sleeve-bodystocking", ["body-suit"])
    assert prod["slug"] == "full-sleeve-bodystocking"
    assert prod["price"] == 893.0
    assert prod["compare_at_price"] == 1050.0
    assert prod["sizes"] == ["34", "36"]
    assert prod["colors"] == ["Black", "Skin"]
    assert prod["video_url"] == "https://www.youtube.com/embed/abc123"
    assert len(prod["images"]) == 2
    assert "<script>" not in prod["description_html"]
    assert "SheCozy" in prod["description_html"]
    assert "SheCozy" in prod["seo_title"]


def test_parse_faq_and_blog_index():
    faq_html = """
    <section class="pt-4 mb-4"><h1>FAQ</h1></section>
    <section class="mb-4">
      <div class="p-4 bg-white">
        <div>1. How do I place an order?</div>
        <div>Order on Bra Shop or call +8809638-078908.</div>
        <div>2. Is Cash on Delivery available?</div>
        <div>Yes, 100% COD across Bangladesh.</div>
      </div>
    </section>
    """
    faqs = parse_faq_html(faq_html)
    assert len(faqs) == 2
    assert faqs[0]["question_en"] == "How do I place an order?"
    assert "SheCozy" in faqs[0]["answer_en"]
    assert "+880 1700-000000" in faqs[0]["answer_en"]
    assert faqs[1]["question_en"] == "Is Cash on Delivery available?"

    blog_html = """
    <div class="card">
      <span class="opacity-50">Editorial</span>
      <a href="https://brashopbd.com/blog/care-guide"><img data-src="https://brashopbd.com/img/b1.webp" /></a>
    </div>
    """
    entries = parse_blog_index_html(blog_html)
    assert len(entries) == 1
    assert entries[0]["category"] == "Editorial"
    assert entries[0]["cover_url"] == "https://brashopbd.com/img/b1.webp"


def test_download_image_preserves_svg_extension(tmp_path: Path):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"<svg></svg>")

    async def _run() -> str:
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            return await download_image(
                client,
                "https://brashopbd.com/public/uploads/all/logo.svg",
                "brands",
                asyncio.Semaphore(2),
                media_dir=tmp_path / "scraped",
            )

    public_path = asyncio.run(_run())
    assert public_path.startswith("/media/scraped/brands/")
    assert public_path.endswith(".svg")
    assert (tmp_path / public_path.removeprefix("/media/")).read_bytes() == b"<svg></svg>"


def test_scraper_json_roundtrip(tmp_path: Path):
    sample = [{"slug": "test-bra", "name_en": "Test Bra", "price": 500.0}]
    p = tmp_path / "products.json"
    p.write_text(json.dumps(sample), encoding="utf-8")
    loaded = json.loads(p.read_text(encoding="utf-8"))
    assert loaded[0]["slug"] == "test-bra"


def _write_catalog(
    data_dir: Path,
    products: list[dict],
    *,
    faqs: list[dict] | None = None,
    banners: list[dict] | None = None,
) -> Path:
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "categories.json").write_text(
        json.dumps([{"slug": "padded-bra", "name_en": "Padded Bra", "name_bn": "প্যাডেড ব্রা"}]),
        encoding="utf-8",
    )
    (data_dir / "products.json").write_text(json.dumps(products), encoding="utf-8")
    if faqs is not None:
        (data_dir / "faqs.json").write_text(json.dumps(faqs), encoding="utf-8")
    if banners is not None:
        (data_dir / "banners.json").write_text(json.dumps(banners), encoding="utf-8")
    return data_dir


def _spec(
    slug: str,
    name: str,
    price: float,
    *,
    is_featured: bool = False,
    best_seller_rank: int | None = None,
) -> dict:
    return {
        "slug": slug,
        "name_en": name,
        "price": price,
        "categories": ["padded-bra"],
        "sizes": ["34"],
        "colors": ["Black"],
        "images": [f"/media/scraped/products/{slug}.jpg"],
        "is_featured": is_featured,
        "best_seller_rank": best_seller_rank,
    }


async def _product_state(db, slug: str) -> tuple[str, str, list[float]]:
    from sqlalchemy import select

    from app.modules.catalog.models import Product, ProductVariant

    product = (await db.execute(select(Product).where(Product.slug == slug))).scalar_one()
    prices = (
        (await db.execute(select(ProductVariant.price).where(ProductVariant.product_id == product.id)))
        .scalars()
        .all()
    )
    return product.name_en, product.status, [float(p) for p in prices]


async def test_import_add_only_keeps_admin_edits_and_adds_new_products(db, tmp_path: Path):
    from scripts.import_scraped import import_scraped_data

    # Arrange: first import, then an admin edits name/price and archives the product
    data_dir = _write_catalog(tmp_path / "scraped", [_spec("bra-a", "Bra A", 500)])
    await import_scraped_data(db, data_dir=data_dir, publish=True)
    name, status, prices = await _product_state(db, "bra-a")
    assert (name, status, prices) == ("Bra A", "active", [500.0])
    from sqlalchemy import update

    from app.modules.catalog.models import Product, ProductVariant

    await db.execute(
        update(Product).where(Product.slug == "bra-a").values(name_en="Admin Name", status="archived")
    )
    await db.execute(update(ProductVariant).values(price=999))

    # Act: source changed bra-a and added bra-b; re-import without updating existing rows
    _write_catalog(data_dir, [_spec("bra-a", "Bra A v2", 450), _spec("bra-b", "Bra B", 700)])
    summary = await import_scraped_data(db, data_dir=data_dir, update_existing=False, publish=True)

    # Assert
    assert await _product_state(db, "bra-a") == ("Admin Name", "archived", [999.0])
    assert await _product_state(db, "bra-b") == ("Bra B", "active", [700.0])
    assert summary["products_created"] == 1
    assert summary["products_skipped"] == 1


async def test_import_full_sync_mirrors_source_and_seeds_base_data_faqs_featured(db, tmp_path: Path):
    from sqlalchemy import func, select

    from app.modules.catalog.models import Category, Product
    from app.modules.content.models import Faq, Setting
    from app.modules.locations.models import Division
    from app.modules.promotions.models import Banner
    from scripts.import_scraped import import_scraped_data

    data_dir = _write_catalog(
        tmp_path / "scraped",
        [_spec("bra-a", "Bra A", 500, is_featured=True, best_seller_rank=1)],
        faqs=[
            {
                "group": "General",
                "question_en": "How to order?",
                "answer_en": "Click Buy Now.",
                "sort_order": 0,
            }
        ],
        banners=[
            {
                "title": "Hero",
                "image_url": "/media/scraped/banners/d.jpg",
                "image_mobile": "/media/scraped/banners/m.png",
                "link_url": "/shop",
                "sort_order": 0,
            }
        ],
    )
    summary = await import_scraped_data(db, data_dir=data_dir, publish=True)

    prod = (await db.execute(select(Product).where(Product.slug == "bra-a"))).scalar_one()
    cat = (await db.execute(select(Category).where(Category.slug == "padded-bra"))).scalar_one()
    banner = (await db.execute(select(Banner))).scalar_one()
    assert "featured" in prod.tags
    assert prod.sold_count == 200
    assert cat.name_bn == "প্যাডেড ব্রা"
    assert banner.image_desktop == "/media/scraped/banners/d.jpg"
    assert banner.image_mobile == "/media/scraped/banners/m.png"
    assert summary["faqs_upserted"] == 1
    assert (await db.execute(select(func.count()).select_from(Faq))).scalar_one() == 1
    assert (await db.execute(select(func.count()).select_from(Division))).scalar_one() > 0
    assert (await db.execute(select(func.count()).select_from(Setting))).scalar_one() > 0

    _write_catalog(data_dir, [_spec("bra-a", "Bra A v2", 450, is_featured=True)])
    summary2 = await import_scraped_data(db, data_dir=data_dir, update_existing=True, publish=True)

    assert await _product_state(db, "bra-a") == ("Bra A v2", "active", [450.0])
    assert summary2["products_updated"] == 1


async def test_fetch_text_with_status_handles_404_and_429_retry():
    calls: dict[str, int] = {"404": 0, "429": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/missing":
            calls["404"] += 1
            return httpx.Response(404, text="Not Found")
        if request.url.path == "/flaky":
            calls["429"] += 1
            if calls["429"] == 1:
                return httpx.Response(429, headers={"Retry-After": "0"})
            return httpx.Response(200, text="recovered")
        return httpx.Response(200, text="ok")

    sem = asyncio.Semaphore(2)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        text, status, reason = await fetch_text_with_status(
            client, "https://brashopbd.com/missing", sem, retries=3
        )
        assert text is None
        assert status == 404
        assert reason == "http_404"
        assert calls["404"] == 1  # never retried on 404

        text2, status2, reason2 = await fetch_text_with_status(
            client, "https://brashopbd.com/flaky", sem, retries=3
        )
        assert text2 == "recovered"
        assert status2 == 200
        assert reason2 is None
        assert calls["429"] == 2


def test_parse_home_and_product_with_no_rebrand():
    home_html = """
    <html><body>
      <div class="home-banner-area">
        <div class="aiz-carousel d-none d-lg-block">
          <a href="#"><img data-src="https://brashopbd.com/b.jpg" alt="Bra Shop BD Sale" /></a>
        </div>
      </div>
    </body></html>
    """
    res = parse_home_html(home_html, rebrand=False)
    assert res["banners"][0]["title"] == "Bra Shop BD Sale"

    prod_html = """
    <html>
      <head>
        <title>Bra A - Bra Shop BD</title>
        <meta name="description" content="Visit https://brashopbd.com" />
      </head>
      <body>
        <h1>Bra A</h1>
        <form id="option-choice-form"></form>
        <strong class="h4 text-primary">৳500</strong>
        <div id="tab_default_1"><p>Original Bra Shop copy</p></div>
      </body>
    </html>
    """
    prod = parse_product_html(prod_html, "https://brashopbd.com/product/bra-a", [], rebrand=False)
    assert "Bra Shop BD" in prod["seo_title"]
    assert "brashopbd.com" in (prod["seo_description"] or "")
    assert "Bra Shop" in prod["description_html"]


async def test_download_image_tracks_stats(tmp_path: Path):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/ok.webp"):
            return httpx.Response(200, content=b"img-bytes")
        return httpx.Response(500)

    stats: dict[str, int] = {"downloaded": 0, "cached": 0, "failed": 0}
    sem = asyncio.Semaphore(2)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        p1 = await download_image(
            client, "https://brashopbd.com/ok.webp", "products", sem, media_dir=tmp_path, stats=stats
        )
        p2 = await download_image(
            client, "https://brashopbd.com/ok.webp", "products", sem, media_dir=tmp_path, stats=stats
        )
        p3 = await download_image(
            client, "https://brashopbd.com/bad.webp", "products", sem, media_dir=tmp_path, stats=stats
        )
    assert p1 == p2 and p1.startswith("/media/scraped/products/")
    assert p3 == "https://brashopbd.com/bad.webp"
    assert stats == {"downloaded": 1, "cached": 1, "failed": 1}



async def test_import_add_only_does_not_restore_items_deleted_or_renamed_in_admin(db, tmp_path: Path):
    from sqlalchemy import delete, func, select, update

    from app.modules.catalog.models import Category, Product
    from app.modules.content.models import Faq
    from app.modules.promotions.models import Banner
    from scripts.import_scraped import import_scraped_data

    async def count(model) -> int:
        return (await db.execute(select(func.count()).select_from(model))).scalar_one()

    # Arrange: loaded once, then an admin deletes the banner, rewords the FAQ, renames the product URL
    # and clears the category's Bengali name
    faqs = [{"question_en": "How to order?", "answer_en": "Click Buy Now."}]
    banners = [{"image_url": "/media/scraped/banners/d.jpg"}]
    data_dir = _write_catalog(tmp_path / "s", [_spec("bra-a", "Bra A", 500)], faqs=faqs, banners=banners)
    await import_scraped_data(db, data_dir=data_dir, update_existing=False, publish=True)
    await db.execute(delete(Banner))
    await db.execute(update(Faq).values(question_en="How do I order?"))
    await db.execute(update(Product).values(slug="bra-a-renamed"))
    await db.execute(update(Category).values(name_bn=None))
    db.expire_all()

    # Act
    await import_scraped_data(db, data_dir=data_dir, update_existing=False, publish=True)

    # Assert
    assert (await count(Banner), await count(Faq), await count(Product)) == (0, 1, 1)
    assert (await db.execute(select(Category.name_bn))).scalar_one() is None

    # Act + Assert: asking for a full match with the source brings the banner back
    await import_scraped_data(db, data_dir=data_dir, update_existing=True, publish=True)
    assert await count(Banner) == 1


async def test_import_keeps_new_product_as_draft_when_its_category_was_deleted_in_admin(db, tmp_path: Path):
    from sqlalchemy import update

    from app.modules.catalog.models import Category
    from scripts.import_scraped import import_scraped_data

    data_dir = _write_catalog(tmp_path / "s", [_spec("bra-a", "Bra A", 500)])
    await import_scraped_data(db, data_dir=data_dir, update_existing=False, publish=True)
    await db.execute(update(Category).values(slug="renamed-by-admin"))
    db.expire_all()

    _write_catalog(data_dir, [_spec("bra-a", "Bra A", 500), _spec("bra-b", "Bra B", 700)])
    await import_scraped_data(db, data_dir=data_dir, update_existing=False, publish=True)

    assert (await _product_state(db, "bra-a"))[1] == "active"
    assert (await _product_state(db, "bra-b"))[1] == "draft"
