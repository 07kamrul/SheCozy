"""scrape_all from first page to last file: what it writes, asks for and says, also when pages fail."""

import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import pytest

from scripts import scrape_brashopbd
from tests.fake_shop import FULL_SHOP, HOME, FakeShop, open_shop

IMAGES = "/media/scraped"
CATEGORIES = [
    ("panty", "Panty and Briefs", "প্যান্টি", f"{IMAGES}/categories/74f71657ff4ff2cf.jpg", None),
    ("padded-bra", "Padded Bra", "প্যাডেড ব্রা", None, "all-type-bra"),
    ("all-type-bra", "All Type Bra", "সব ধরনের ব্রা", None, None),
    # Its picture could not be loaded, so the address in the source shop stays.
    ("nightwear", "Nightwear", "নাইটওয়্যার", "https://brashopbd.com/img/night.webp", None),
    ("tops", "Tops", "টপস", None, None),
]
SOFT_BRA = {
    "slug": "soft-bra",
    "url": "https://brashopbd.com/product/soft-bra",
    "name_en": "Soft Bra",
    "price": 893.0,
    "compare_at_price": 1050.0,
    "brand": "Guddi",
    "categories": ["panty", "padded-bra"],
    "sizes": ["34", "36"],
    "colors": ["Black"],
    "in_stock": True,
    "images": [f"{IMAGES}/products/04b5ceb980b2b1b3.webp", f"{IMAGES}/products/c0cbca0222d09d3c.webp"],
    "video_url": "https://www.youtube.com/embed/abc",
    "short_description": "Soft bra from SheCozy.",
    "description_html": "<div><p>Soft cups from SheCozy.</p></div>",
    "seo_title": "Soft Bra | SheCozy",
    "seo_description": "Soft bra from SheCozy.",
    "is_featured": True,
    "best_seller_rank": 2,
}


def _plain_product(slug: str, name: str, **fields: Any) -> dict[str, Any]:
    """What a page without a form, pictures or description turns into."""
    return {
        "slug": slug,
        "url": f"https://brashopbd.com/product/{slug}",
        "name_en": name,
        "price": 0.0,
        "compare_at_price": None,
        "brand": None,
        "categories": [],
        "sizes": ["Free Size"],
        "colors": ["Assorted"],
        "in_stock": True,
        "images": [],
        "video_url": None,
        "short_description": name,
        "description_html": f"<p>{name}</p>",
        "seo_title": name,
        "seo_description": None,
        "is_featured": False,
        "best_seller_rank": None,
        **fields,
    }


LACE_PANTY = _plain_product(
    "lace-panty", "Lace Panty", price=250.0, categories=["panty"], in_stock=False, best_seller_rank=1
)
EXPECTED: dict[str, Any] = {
    "categories": [
        {
            "slug": slug,
            "name_en": name,
            "name_bn": name_bn,
            "url": f"https://brashopbd.com/category/{slug}",
            "image_url": image,
            "parent_slug": parent,
        }
        for slug, name, name_bn, image, parent in CATEGORIES
    ],
    "brands": [
        {"slug": "guddi", "name": "Guddi", "logo_url": f"{IMAGES}/brands/d2a683b2cd4df21c.svg"},
        {"slug": "juliet-x", "name": "Juliet X", "logo_url": None},
    ],
    "products": [
        LACE_PANTY,
        SOFT_BRA,
        _plain_product("net-top", "Net Top", price=300.0, brand="Juliet X"),
        _plain_product("flaky", "Flaky"),  # last: it answered at the third attempt
    ],
    "banners": [
        {
            "title": "SheCozy sale",
            "image_url": f"{IMAGES}/banners/74f71657ff4ff2cf.jpg",
            "image_mobile": f"{IMAGES}/banners/05321e96c90bcf00.jpg",
            "link_url": "/category/panty",
            "sort_order": 0,
        }
    ],
    "blogs": [
        {
            "slug": "care-guide",
            "title": "SheCozy care guide",
            "excerpt": "Wash by hand.",
            "content_html": "<p>Wash by hand.</p>",
            "cover_url": f"{IMAGES}/blog/a832f0bc437f0c77.webp",
            "category": "Editorial",
        },
        {
            "slug": "fit-guide",
            "title": "Fit guide",
            "excerpt": "Measure twice at SheCozy.",
            "content_html": "<p>Measure twice at SheCozy.</p>",
            "cover_url": f"{IMAGES}/blog/24273a11c7fb476a.jpg",
            "category": "Care & Hygiene",
        },
    ],
    "pages": [
        {
            "slug": "return-policy",
            "title_en": "Return Policy",
            "title_bn": "রিটার্ন পলিসি",
            "content_en": "<p>Return it to SheCozy.</p>",
        },
        {"slug": "terms", "title_en": "Terms & Conditions", "title_bn": "শর্তাবলী", "content_en": ""},
        {
            "slug": "about-us",
            "title_en": "About Us",
            "title_bn": "আমাদের সম্পর্কে",
            "content_en": (
                "<div>About Us SheCozy is a trusted online lingerie store in Dhaka, Bangladesh.</div>"
            ),
        },
    ],
    "faqs": [
        {
            "group": "General",
            "question_en": "How do I order?",
            "answer_en": "Call SheCozy.",
            "sort_order": 0,
        },
        {"group": "General", "question_en": "Is COD available?", "answer_en": "Yes.", "sort_order": 1},
    ],
    "failed_products": [
        {"url": f"https://brashopbd.com/product/{slug}", "status_code": status, "reason": reason}
        for slug, status, reason in (
            ("cup-bra", 200, "parse_error:ValueError"),
            ("empty-page", 200, "fetch_failed"),
            ("deleted", 404, "http_404"),
        )
    ],
}
REPORT = {
    "categories": 5,
    "brands": 2,
    "products": 4,
    "failed_products": 3,
    "failed_reasons": {"parse_error:ValueError": 1, "fetch_failed": 1, "http_404": 1},
    "featured_products": 1,
    "best_selling_products": 2,
    "banners": 1,
    "blogs": 2,
    "faqs": 2,
    "pages": 3,
    "images": {"downloaded": 8, "cached": 0, "failed": 1},
}
PRODUCT_PAGES = ["lace-panty", "soft-bra", "cup-bra", "empty-page", "deleted", "flaky", "net-top"]
ORDER = [
    *["GET /", "GET /categories"],
    *[f"POST /home/section/{name}" for name in ("featured", "best_selling", "home_categories")],
    *[f"GET /category/{page}" for page in ("panty", "padded-bra", "padded-bra?page=2", "all-type-bra")],
    *["GET /category/nightwear"] * 3,
    "GET /category/tops",
    *["GET /search", "GET /search?page=2", "GET /search?page=3", "GET /sitemap.xml"],
    *[f"GET /product/{slug}" for slug in PRODUCT_PAGES],
    *["GET /product/flaky"] * 2,
    *["GET /brands", "GET /blog", "GET /blog/care-guide", "GET /blog/fit-guide", "GET /blog/deleted"],
    *[f"GET /{page}" for page in ("faq", "return-policy", "privacy-policy", "terms", "support-policy")],
    "GET /about-us",
    *[f"GET /img/{name}" for name in ("sale.jpg", "sale-phone.jpg", "sale.jpg")],
    *["GET /img/night.webp"] * 3,
    *[f"GET /img/{name}" for name in ("care.webp", "fit.jpg", "guddi.svg", "soft-1.webp")],
    *["GET /img/soft-2"] * 2,
]


async def _run(tmp_path: Path, **options: Any) -> dict[str, Any]:
    return await scrape_brashopbd.scrape_all(
        **{
            "limit": None,
            "concurrency": 4,
            "skip_images": False,
            "skip_content": False,
            "data_dir": tmp_path / "data",
            "media_root": tmp_path / "media",
            **options,
        }
    )


def _rows(tmp_path: Path, name: str) -> Any:
    return json.loads((tmp_path / "data" / f"{name}.json").read_text(encoding="utf-8"))


@pytest.fixture
def shop(monkeypatch: pytest.MonkeyPatch) -> FakeShop:
    shop = FakeShop(FULL_SHOP)
    open_shop(monkeypatch, shop)
    return shop


async def test_a_full_run_writes_these_files(shop: FakeShop, tmp_path: Path) -> None:
    report = await _run(tmp_path)

    written = {path.stem: path.read_text(encoding="utf-8") for path in (tmp_path / "data").iterdir()}
    assert sorted(written) == sorted([*EXPECTED, "scrape_report"])
    for name, rows in EXPECTED.items():
        assert json.loads(written[name]) == rows, name
        assert written[name] == json.dumps(rows, indent=2, ensure_ascii=False), f"{name}: order or format"
    assert report == REPORT
    assert written["scrape_report"] == json.dumps(REPORT, indent=2)


async def test_a_full_run_stores_every_picture_it_could_load(shop: FakeShop, tmp_path: Path) -> None:
    await _run(tmp_path)

    media = tmp_path / "media"
    stored = {str(p.relative_to(media)): p.read_bytes() for p in media.rglob("*") if p.is_file()}
    assert stored == {
        "scraped/banners/05321e96c90bcf00.jpg": b"sale-phone",
        "scraped/banners/74f71657ff4ff2cf.jpg": b"sale",
        "scraped/blog/24273a11c7fb476a.jpg": b"fit",
        "scraped/blog/a832f0bc437f0c77.webp": b"care",
        "scraped/brands/d2a683b2cd4df21c.svg": b"<svg></svg>",
        "scraped/categories/74f71657ff4ff2cf.jpg": b"sale",
        "scraped/products/04b5ceb980b2b1b3.webp": b"soft-1",
        "scraped/products/c0cbca0222d09d3c.webp": b"soft-2",
    }


async def test_pages_are_asked_for_in_this_order_with_these_pauses(shop: FakeShop, tmp_path: Path) -> None:
    await _run(tmp_path)

    assert shop.asked() == ORDER
    # Twice a page (category, product), then a picture three times, then one once.
    assert shop.waits == pytest.approx([0.5, 1.0, 0.5, 1.0, 0.4, 0.8, 1.2, 0.4])


async def test_home_sections_are_asked_for_with_the_page_token(shop: FakeShop, tmp_path: Path) -> None:
    await _run(tmp_path)

    sections = [r for r in shop.requests if r.method == "POST"]
    assert [r.content for r in sections] == [b"_token=token-1"] * 3
    assert {r.headers["x-requested-with"] for r in sections} == {"XMLHttpRequest"}
    assert {r.headers["referer"] for r in sections} == {"https://brashopbd.com/"}
    assert all(r.headers["user-agent"].startswith("Mozilla/5.0") for r in shop.requests)


async def test_progress_and_result_are_printed(
    shop: FakeShop, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    await _run(tmp_path)

    assert capsys.readouterr().out.splitlines() == [
        "[1/5] Fetching homepage, categories, and AJAX home sections: https://brashopbd.com",
        "      Found 5 categories, 1 hero banners, 1 featured, 2 best-selling.",
        "[2/5] Discovering products across categories, /search, and /sitemap.xml...",
        "      Discovered 7 unique products (scraping 7).",
        "[3/5] Scraping product detail pages...",
        "      Products scraped: 7/7",
        "[4/5] Scraping brands, blogs, FAQs, and policy pages...",
        f"[5/5] Downloading images locally to {tmp_path / 'media' / 'scraped'} ...",
        "      Product images processed: 4/4",
        f"Scrape complete: {REPORT}",
    ]


async def test_a_second_run_loads_only_the_pictures_it_does_not_have(shop: FakeShop, tmp_path: Path) -> None:
    await _run(tmp_path)
    shop.requests.clear()

    report = await _run(tmp_path)

    assert report["images"] == {"downloaded": 0, "cached": 8, "failed": 1}
    assert {key for key in shop.asked() if "/img/" in key} == {"GET /img/night.webp"}
    assert _rows(tmp_path, "banners") == EXPECTED["banners"]


async def test_products_are_written_in_the_order_they_arrive(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    slower_than = {"GET /product/lace-panty": "GET /product/flaky"}
    open_shop(monkeypatch, FakeShop(FULL_SHOP, slower_than))

    await _run(tmp_path, skip_images=True)

    slugs = [product["slug"] for product in _rows(tmp_path, "products")]
    assert slugs == ["soft-bra", "net-top", "flaky", "lace-panty"]


async def test_products_are_loaded_in_batches_of_thirty(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    slugs = [f"p{number}" for number in range(31)]
    pages = {f"GET /product/{slug}": f"<h1>{slug}</h1>" for slug in slugs}
    links = "".join(f'<a href="/product/{slug}"></a>' for slug in slugs)
    shop = FakeShop(
        {"GET /": "<p>home</p>", "GET /search": links, **pages},
        slower_than={"GET /product/p0": "GET /product/p29"},
    )
    open_shop(monkeypatch, shop)

    await _run(tmp_path, skip_content=True)

    # The slow first page holds back the second batch, not the rest of the first one.
    assert [p["slug"] for p in _rows(tmp_path, "products")] == [*slugs[1:30], "p0", "p30"]
    assert shop.asked()[-1] == "GET /product/p30"
    printed = capsys.readouterr().out
    assert "      Products scraped: 30/31\n      Products scraped: 31/31\n" in printed
    assert "      Product images processed: 20/31\n      Product images processed: 31/31\n" in printed


async def test_never_more_pages_at_once_than_asked_for(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    pictures = "".join(f'<img src="/img/{number}.jpg">' for number in range(20))
    pages = {
        "GET /": "<p>home</p>",
        "GET /search": "".join(f'<a href="/product/p{number}"></a>' for number in range(9)),
        "GET /product/p0": f'<h1>P</h1><div class="product-gallery">{pictures}</div>',
    }
    for options, most_at_once in (({"skip_images": True}, 2), ({}, 8)):  # pictures: at least 8 at once
        shop = FakeShop(pages)
        open_shop(monkeypatch, shop)

        await _run(tmp_path, concurrency=2, **options)

        assert shop.most_at_once == most_at_once


async def test_limit_and_skip_flags_leave_the_rest_out(shop: FakeShop, tmp_path: Path) -> None:
    report = await _run(tmp_path, limit=2, skip_images=True, skip_content=True)

    source = "https://brashopbd.com/img"
    pictures = [f"{source}/soft-1.webp", f"{source}/soft-2"]
    assert _rows(tmp_path, "products") == [LACE_PANTY, {**SOFT_BRA, "images": pictures}]
    assert _rows(tmp_path, "brands") == [{"slug": "guddi", "name": "Guddi", "logo_url": None}]
    assert [_rows(tmp_path, name) for name in ("blogs", "pages", "faqs", "failed_products")] == [[]] * 4
    assert report["images"] == {"downloaded": 0, "cached": 0, "failed": 0}
    assert shop.asked() == ORDER[: ORDER.index("GET /product/soft-bra") + 1]
    assert not any((tmp_path / "media" / "scraped").iterdir())


async def test_a_limit_of_zero_scrapes_no_product(shop: FakeShop, tmp_path: Path) -> None:
    report = await _run(tmp_path, limit=0, skip_images=True, skip_content=True)

    assert (report["products"], report["failed_products"]) == (0, 0)


async def test_source_text_is_kept_without_rebranding(shop: FakeShop, tmp_path: Path) -> None:
    await _run(tmp_path, rebrand=False, skip_images=True)

    texts = {name: json.dumps(_rows(tmp_path, name)) for name in EXPECTED}
    assert not any("SheCozy" in text for text in texts.values())
    shown = Counter(name for name, text in texts.items() if "Bra Shop" in text)
    assert sorted(shown) == ["banners", "blogs", "faqs", "pages", "products"]


async def test_nothing_is_written_when_the_home_page_is_down(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    shop = FakeShop({**FULL_SHOP, "GET /": 503})
    open_shop(monkeypatch, shop)

    with pytest.raises(RuntimeError, match=r"^Failed to fetch https://brashopbd\.com$"):
        await _run(tmp_path)

    assert shop.asked() == ["GET /"] * 3
    assert list((tmp_path / "data").iterdir()) == []


async def test_a_home_page_without_token_is_scraped_without_its_sections(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    shop = FakeShop({**FULL_SHOP, "GET /": HOME.replace("csrf-token", "other")})
    open_shop(monkeypatch, shop)

    report = await _run(tmp_path, skip_images=True, skip_content=True)

    assert not any(key.startswith("POST") for key in shop.asked())
    assert (report["featured_products"], report["best_selling_products"]) == (0, 0)
    assert "tops" not in {category["slug"] for category in _rows(tmp_path, "categories")}


async def test_home_sections_that_fail_are_tried_twice_and_left_out(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    broken = {
        "POST /home/section/featured": 500,
        "POST /home/section/best_selling": OSError("line cut"),
        "POST /home/section/home_categories": "",
    }
    shop = FakeShop({**FULL_SHOP, **broken})
    open_shop(monkeypatch, shop)

    report = await _run(tmp_path, limit=0, skip_images=True, skip_content=True)

    assert Counter(key for key in shop.asked() if key.startswith("POST")) == dict.fromkeys(broken, 2)
    assert sorted(shop.waits[:6]) == pytest.approx([0.4] * 3 + [0.8] * 3)
    assert (report["featured_products"], report["best_selling_products"]) == (0, 0)


@pytest.mark.parametrize(
    ("argv", "expected"),
    [
        ([], ((None, 6, False, False), {"data_dir": None, "media_root": None, "rebrand": True})),
        (
            [
                *["--limit", "5", "--concurrency", "2", "--skip-images", "--skip-content"],
                *["--data-dir", "d", "--media-root", "m", "--no-rebrand"],
            ],
            ((5, 2, True, True), {"data_dir": Path("d"), "media_root": Path("m"), "rebrand": False}),
        ),
    ],
)
def test_command_line_options_reach_the_run(
    monkeypatch: pytest.MonkeyPatch, argv: list[str], expected: tuple[tuple, dict[str, Any]]
) -> None:
    calls: list[tuple[tuple, dict[str, Any]]] = []

    async def note_call(*args: Any, **options: Any) -> None:
        calls.append((args, options))

    monkeypatch.setattr(scrape_brashopbd, "scrape_all", note_call)
    monkeypatch.setattr(sys, "argv", ["scrape_brashopbd", *argv])

    scrape_brashopbd.main()

    assert calls == [expected]
