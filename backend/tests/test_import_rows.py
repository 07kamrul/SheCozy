"""The exact rows scripts.import_scraped writes for one small scrape, and who commits them."""

import json
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import func, select, update

from app.core.db import SessionFactory
from app.modules.catalog.models import (
    AttributeValue,
    Brand,
    Category,
    Product,
    ProductImage,
    ProductVariant,
)
from app.modules.content.models import BlogCategory, BlogPost, Faq, ImportedItem, Page
from app.modules.inventory.models import InventoryLevel
from app.modules.promotions.models import Banner, HomeSection
from app.seed import DEMO_PRODUCTS, _seed_catalog
from scripts import import_scraped
from scripts.import_scraped import import_scraped_data

MEDIA = "/media/scraped"
SOFT_BRA = {
    "slug": "soft-bra",
    "name_en": "Soft Bra",
    "price": 893.0,
    "compare_at_price": 1050.0,
    "brand": "Guddi",
    "categories": ["padded-bra", "all-type-bra", "unknown"],
    "sizes": ["34", "36", " 34 "],
    "colors": ["Black", "black", "Baby Pink"],
    "in_stock": True,
    "images": [f"{MEDIA}/a1.webp", f"{MEDIA}/a2.webp", f"{MEDIA}/a1.webp", ""],
    "video_url": "https://www.youtube.com/embed/abc",
    "short_description": "Soft.",
    "description_html": "<p>Soft cups.</p>",
    "seo_title": "Soft Bra | SheCozy",
    "seo_description": "Soft bra.",
    "is_featured": True,
    "best_seller_rank": 3,
}
SCRAPE: dict[str, list[Any]] = {
    "categories": [
        {
            "slug": "padded-bra",
            "name_en": "Padded Bra",
            "name_bn": "প্যাডেড ব্রা",
            "image_url": f"{MEDIA}/pb.webp",
            "parent_slug": "all-type-bra",
        },
        {"slug": "all-type-bra", "name_en": "All Type Bra", "image_url": None, "parent_slug": None},
        {"slug": "bikini-set", "name_en": "See More", "name_bn": "", "image_url": f"{MEDIA}/b.webp"},
        {"slug": "orphan", "name_en": " Orphan ", "parent_slug": "missing"},
    ],
    "brands": [
        {"slug": "guddi", "name": "Guddi", "logo_url": f"{MEDIA}/g.webp"},
        {"name": "Like Me"},
        "Kiss Me",
    ],
    "products": [
        SOFT_BRA,
        {"slug": "plain-panty", "name_en": "Plain Panty", "price": None, "categories": ["gone"]},
        {
            "slug": "net-top",
            "name_en": "Net Top",
            "price": 300,
            "categories": ["bikini-set"],
            "brand": "Unknown Co",
            "in_stock": False,
            "best_seller_rank": 50,
        },
    ],
    "banners": [
        {
            "title": "Sale",
            "image_url": f"{MEDIA}/d.jpg",
            "image_mobile": f"{MEDIA}/m.jpg",
            "link_url": "#",
            "sort_order": 5,
        },
        {"title": "", "image_url": f"{MEDIA}/e.jpg"},
        {"title": "No picture"},
        {"title": "Again", "image_url": f"{MEDIA}/d.jpg"},
    ],
    "blogs": [
        {
            "slug": "care-guide",
            "title": "Care guide",
            "excerpt": "Wash.",
            "content_html": "<p>Wash by hand.</p>",
            "cover_url": f"{MEDIA}/c.webp",
            "category": "Editorial",
        },
        {"slug": "fit-guide", "title": "Fit guide"},
    ],
    "pages": [
        {
            "slug": "return-policy",
            "title_en": "Return Policy",
            "title_bn": "রিটার্ন পলিসি",
            "content_en": "<p>Return it.</p>",
        },
        {"slug": "about-us", "title_en": "About Us", "content_en": None},
    ],
    "faqs": [
        {"group": "General", "question_en": "How to order?", "answer_en": "Click.", "sort_order": 4},
        {"question_en": " Is COD available? ", "answer_en": "Yes."},
        {"question_en": "Unanswered?", "answer_en": " "},
        {"question_en": "how to order?", "answer_en": "Call us."},
    ],
}
SUMMARY = {
    "categories": 4,
    "brands": 3,
    "products_upserted": 3,
    "products_created": 3,
    "products_updated": 0,
    "products_skipped": 0,
    "descriptions_backfilled": 0,
    "variants_upserted": 6,
    "banners_added": 2,
    "blogs_upserted": 2,
    "pages_upserted": 2,
    "faqs_upserted": 3,
}


def _write(folder: Path, **changed: list[Any]) -> Path:
    for name, rows in {**SCRAPE, **changed}.items():
        (folder / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
    return folder


async def _rows(db, *columns: Any, by: Any) -> list[tuple]:
    db.expire_all()
    return [tuple(row) for row in await db.execute(select(*columns).order_by(by))]


async def _count(db, model: Any) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


# ---------- a new shop ----------
async def test_categories_and_brands_of_a_published_import(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    c, b = Category, Brand
    # Parents come first. Link text instead of a name, blank names and unknown parents are put right.
    assert await _rows(db, c.slug, c.name_en, c.name_bn, c.parent_id, c.image_url, c.sort_order, by=c.id) == [
        ("all-type-bra", "All Type Bra", None, None, None, 0),
        ("bikini-set", "Bikini Set", None, None, f"{MEDIA}/b.webp", 1),
        ("padded-bra", "Padded Bra", "প্যাডেড ব্রা", 1, f"{MEDIA}/pb.webp", 2),
        ("orphan", "Orphan", None, None, None, 3),
    ]
    assert await _rows(db, b.slug, b.name, b.logo_url, b.is_active, by=b.id) == [
        ("guddi", "Guddi", f"{MEDIA}/g.webp", True),
        ("like-me", "Like Me", None, True),
        ("kiss-me", "Kiss Me", None, True),
    ]


async def test_products_of_a_published_import(db, tmp_path: Path) -> None:
    summary = await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    p, i = Product, ProductImage
    assert summary == SUMMARY
    assert list(summary) == list(SUMMARY), "the log shows the numbers in this order"
    texts = (p.short_description, p.description_html, p.seo_title, p.seo_description, p.video_url)
    assert await _rows(db, p.slug, p.name_en, *texts, by=p.id) == [
        (
            *("soft-bra", "Soft Bra", "Soft.", "<p>Soft cups.</p>", "Soft Bra | SheCozy", "Soft bra."),
            "https://www.youtube.com/embed/abc",
        ),
        ("plain-panty", "Plain Panty", None, "<p>Plain Panty</p>", "Plain Panty", None, None),
        ("net-top", "Net Top", None, "<p>Net Top</p>", "Net Top", None, None),
    ]
    links = (p.brand_id, p.primary_category_id, p.status, p.is_featured, p.tags, p.sold_count)
    assert await _rows(db, *links, by=p.id) == [
        (1, 3, "active", True, ["featured", "new"], 190),
        (None, 1, "draft", False, ["new"], 0),  # its category is gone: staff must choose one first
        (None, 2, "active", False, ["new"], 1),
    ]
    assert await _rows(db, i.product_id, i.url, i.alt, i.sort_order, by=i.id) == [
        (1, f"{MEDIA}/a1.webp", "Soft Bra", 0),
        (1, f"{MEDIA}/a2.webp", "Soft Bra", 1),
    ]


async def test_variants_and_stock_of_a_published_import(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    v, a, s = ProductVariant, AttributeValue, InventoryLevel
    assert await _rows(db, v.sku, v.price, v.compare_at_price, by=v.id) == [
        ("SC-1-19FC37", Decimal("893.00"), Decimal("1050.00")),
        ("SC-1-40BE94", Decimal("893.00"), Decimal("1050.00")),
        ("SC-1-2FB189", Decimal("893.00"), Decimal("1050.00")),
        ("SC-1-D46B15", Decimal("893.00"), Decimal("1050.00")),
        ("SC-2-869FBD", Decimal("0.00"), None),
        ("SC-3-869FBD", Decimal("300.00"), None),
    ]
    labels = [variant.label for variant in (await db.execute(select(v).order_by(v.id))).scalars()]
    assert labels == [
        *("34 / Black", "34 / Baby Pink", "36 / Black", "36 / Baby Pink"),
        *["Free Size / Assorted"] * 2,
    ]
    assert await _rows(db, a.value, a.label_bn, a.color_hex, by=a.id) == [
        ("34", None, None),
        ("Black", "কালো", "#111111"),
        ("Baby Pink", "বেবি পিংক", "#F8C8DC"),
        ("36", None, None),
        ("Free Size", "ফ্রি সাইজ", None),
        ("Assorted", "মিশ্র রং", None),
    ]
    assert await _rows(db, s.variant_id, s.on_hand, s.reserved, by=s.variant_id) == [
        *[(variant_id, 20, 0) for variant_id in range(1, 6)],
        (6, 0, 0),
    ]


async def test_content_of_a_published_import(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    b, p, f = Banner, BlogPost, Faq
    assert await _rows(
        db, b.title, b.image_desktop, b.image_mobile, b.link_url, b.sort_order, b.is_active, by=b.id
    ) == [
        ("Sale", f"{MEDIA}/d.jpg", f"{MEDIA}/m.jpg", "/shop", 5, True),
        (None, f"{MEDIA}/e.jpg", f"{MEDIA}/e.jpg", "/shop", 1, True),
    ]
    posts = select(p.slug, p.title, p.excerpt, p.content_html, p.cover_url, BlogCategory.name, p.status)
    posts = posts.join(BlogCategory, BlogCategory.id == p.category_id).order_by(p.id)
    assert [tuple(row) for row in await db.execute(posts)] == [
        (
            *("care-guide", "Care guide", "Wash.", "<p>Wash by hand.</p>", f"{MEDIA}/c.webp", "Editorial"),
            "published",
        ),
        ("fit-guide", "Fit guide", None, "", None, "Care & Hygiene", "published"),
    ]
    assert await _rows(db, Page.slug, Page.title_en, Page.title_bn, Page.content_en, by=Page.id) == [
        ("return-policy", "Return Policy", "রিটার্ন পলিসি", "<p>Return it.</p>"),
        ("about-us", "About Us", None, ""),
    ]
    # The same question again replaces the first answer.
    assert await _rows(db, f.group, f.question_en, f.answer_en, f.sort_order, by=f.id) == [
        ("General", "How to order?", "Call us.", 3),
        ("General", "Is COD available?", "Yes.", 1),
    ]
    sections = await _rows(db, HomeSection.type, by=HomeSection.id)
    assert sections.count(("product_grid",)) == 3, "one per top category"


async def test_what_was_loaded_is_remembered(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    items = await _rows(db, ImportedItem.kind, ImportedItem.key, by=ImportedItem.kind)
    assert sorted(items) == [
        *[("banner", f"{MEDIA}/{name}.jpg") for name in "de"],
        *[("blog", slug) for slug in ("care-guide", "fit-guide")],
        *[("brand", slug) for slug in ("guddi", "kiss-me", "like-me")],
        *[("category", slug) for slug in ("all-type-bra", "bikini-set", "orphan", "padded-bra")],
        *[("faq", question) for question in ("how to order?", "is cod available?")],
        *[("page", slug) for slug in ("about-us", "return-policy")],
        *[("product", slug) for slug in ("net-top", "plain-panty", "soft-bra")],
    ]


async def _assert_all_hidden(db) -> None:
    p, b = Product, BlogPost
    assert await _rows(db, p.status, p.published_at, p.sold_count, by=p.id) == [("draft", None, 0)] * 3
    assert set(await _rows(db, InventoryLevel.on_hand, by=InventoryLevel.variant_id)) == {(0,)}
    assert await _rows(db, Banner.is_active, by=Banner.id) == [(False,)] * 2
    assert await _rows(db, b.status, b.published_at, by=b.id) == [("draft", None)] * 2
    assert await _rows(db, Page.is_active, by=Page.id) == [(False,)] * 2
    assert set(await _rows(db, Brand.is_active, Brand.logo_url, by=Brand.id)) == {(False, None)}
    assert set(await _rows(db, Category.image_url, by=Category.id)) == {(None,)}
    assert (await _count(db, Faq), await _count(db, HomeSection)) == (0, 0)


async def test_unpublished_import_writes_the_same_catalog_but_hidden(db, tmp_path: Path) -> None:
    summary = await import_scraped_data(db, data_dir=_write(tmp_path), publish=False)

    assert summary == {**SUMMARY, "faqs_upserted": 0}
    await _assert_all_hidden(db)
    p = Product
    assert await _rows(db, p.slug, p.primary_category_id, p.is_featured, p.tags, by=p.id) == [
        ("soft-bra", 3, True, ["featured", "new"]),
        ("plain-panty", 1, False, ["new"]),
        ("net-top", 2, False, ["new"]),
    ]


async def test_import_stays_hidden_when_the_caller_does_not_say_publish(db, tmp_path: Path) -> None:
    summary = await import_scraped_data(db, data_dir=_write(tmp_path))

    assert summary["products_created"] == 3
    await _assert_all_hidden(db)


# ---------- loading again ----------
CHANGED = {
    "categories": [
        {"slug": "padded-bra", "name_en": "Renamed", "image_url": f"{MEDIA}/new.webp"},
        {"slug": "all-type-bra", "name_en": "Renamed", "name_bn": "নতুন", "image_url": f"{MEDIA}/new.webp"},
    ],
    "brands": [{"slug": "like-me", "name": "Renamed", "logo_url": f"{MEDIA}/new.webp"}],
    "products": [
        {
            **SOFT_BRA,
            "name_en": "Soft Bra 2",
            "price": 700,
            "compare_at_price": None,
            "brand": None,
            "categories": ["all-type-bra"],
            "sizes": ["34"],
            "colors": ["Black", "Red"],
            "images": [f"{MEDIA}/a3.webp", f"{MEDIA}/a1.webp"],
            "video_url": "https://www.youtube.com/embed/new",
            "short_description": "",
            "description_html": "",
            "is_featured": False,
            "best_seller_rank": 1,
        },
        {"slug": "net-top", "name_en": "Net Top", "price": 300, "best_seller_rank": 2},
    ],
    "blogs": [{"slug": "care-guide", "title": "Care guide 2"}, {"slug": "new-post", "title": "New"}],
    "pages": [
        {"slug": "return-policy", "title_en": "Renamed", "content_en": "<p>New terms.</p>"},
        {"slug": "about-us", "title_en": "Renamed", "content_en": ""},
    ],
    "faqs": [{"question_en": "HOW TO ORDER?", "answer_en": "By phone.", "sort_order": 9}],
}


async def test_full_reimport_updates_rows_in_place(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    summary = await import_scraped_data(db, data_dir=_write(tmp_path, **CHANGED), publish=True)

    assert summary == {
        **{"categories": 4, "brands": 3, "products_upserted": 2, "products_created": 0},
        **{"products_updated": 2, "products_skipped": 0, "descriptions_backfilled": 0},
        **{"variants_upserted": 3, "banners_added": 0},
        **{"blogs_upserted": 2, "pages_upserted": 2, "faqs_upserted": 1},
    }
    c, b, p = Category, Brand, Product
    # Only what was empty is filled in: names, pictures and parents that are there stay.
    assert await _rows(db, c.name_en, c.name_bn, c.image_url, c.parent_id, by=c.id) == [
        ("All Type Bra", "নতুন", f"{MEDIA}/new.webp", None),
        ("Bikini Set", None, f"{MEDIA}/b.webp", None),
        ("Padded Bra", "প্যাডেড ব্রা", f"{MEDIA}/pb.webp", 1),
        ("Orphan", None, None, None),
    ]
    assert (await _rows(db, b.name, b.logo_url, by=b.id))[1] == ("Like Me", f"{MEDIA}/new.webp")
    texts = (p.name_en, p.short_description, p.description_html, p.video_url, p.seo_title)
    assert (await _rows(db, *texts, by=p.id))[0] == (
        *("Soft Bra 2", "Soft.", "<p>Soft cups.</p>"),
        *("https://www.youtube.com/embed/abc", "Soft Bra | SheCozy"),
    )
    # No product is marked as featured this time, so the first ones are. A sold number is never changed.
    links = (p.brand_id, p.primary_category_id, p.status, p.is_featured, p.tags, p.sold_count)
    assert await _rows(db, *links, by=p.id) == [
        (1, 1, "active", True, ["featured", "new"], 190),
        (None, 1, "draft", False, ["new"], 0),
        (None, 1, "active", True, ["featured", "new"], 1),
    ]


async def test_full_reimport_adds_pictures_and_options_and_changes_prices(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    await import_scraped_data(db, data_dir=_write(tmp_path, **CHANGED), publish=True)

    i, v, s = ProductImage, ProductVariant, InventoryLevel
    assert await _rows(db, i.url, i.alt, i.sort_order, by=i.id) == [
        (f"{MEDIA}/a1.webp", "Soft Bra", 0),
        (f"{MEDIA}/a2.webp", "Soft Bra", 1),
        (f"{MEDIA}/a3.webp", "Soft Bra 2", 0),
    ]
    stocked = select(v.sku, v.price, v.compare_at_price, s.on_hand).join(s, s.variant_id == v.id)
    old, new = (Decimal("893.00"), Decimal("1050.00")), (Decimal("700.00"), None)
    assert [tuple(row) for row in await db.execute(stocked.order_by(v.id))] == [
        ("SC-1-19FC37", *new, 20),
        ("SC-1-40BE94", *old, 20),
        ("SC-1-2FB189", *old, 20),
        ("SC-1-D46B15", *old, 20),
        ("SC-2-869FBD", Decimal("0.00"), None, 20),
        ("SC-3-869FBD", Decimal("300.00"), None, 0),
        ("SC-1-B94BD1", *new, 20),
    ]


async def test_full_reimport_updates_content_in_place(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    await import_scraped_data(db, data_dir=_write(tmp_path, **CHANGED), publish=True)

    p, f = BlogPost, Faq
    assert await _rows(db, p.slug, p.title, p.excerpt, p.content_html, p.cover_url, by=p.id) == [
        ("care-guide", "Care guide 2", "Wash.", "<p>Wash by hand.</p>", f"{MEDIA}/c.webp"),
        ("fit-guide", "Fit guide", None, "", None),
        ("new-post", "New", None, "", None),
    ]
    assert await _rows(db, Page.title_en, Page.content_en, by=Page.id) == [
        ("Return Policy", "<p>New terms.</p>"),
        ("About Us", ""),
    ]
    assert await _rows(db, f.question_en, f.answer_en, f.sort_order, by=f.id) == [
        ("How to order?", "By phone.", 9),
        ("Is COD available?", "Yes.", 1),
    ]


async def test_add_only_reimport_changes_nothing_that_is_there(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)
    names = (Product.name_en, Product.sold_count, Product.tags)
    before = await _rows(db, *names, by=Product.id)

    summary = await import_scraped_data(
        db, data_dir=_write(tmp_path, **CHANGED), update_existing=False, publish=True
    )

    assert summary == {
        **{"categories": 4, "brands": 3, "products_upserted": 0, "products_created": 0},
        **{"products_updated": 0, "products_skipped": 2, "descriptions_backfilled": 0},
        **{"variants_upserted": 0, "banners_added": 0},
        **{"blogs_upserted": 1, "pages_upserted": 0, "faqs_upserted": 0},
    }
    assert await _rows(db, *names, by=Product.id) == before
    assert await _rows(db, BlogPost.title, by=BlogPost.id) == [("Care guide",), ("Fit guide",), ("New",)]


@pytest.mark.parametrize("replace_demo", [True, False])
async def test_demo_products_are_archived_only_when_asked(db, tmp_path: Path, replace_demo: bool) -> None:
    await _seed_catalog(db)
    demo = [product["slug"] for product in DEMO_PRODUCTS]

    await import_scraped_data(db, data_dir=_write(tmp_path), replace_demo=replace_demo, publish=True)

    db.expire_all()
    rows = (await db.execute(select(Product).where(Product.slug.in_(demo)))).scalars().all()
    expected = ("archived", True) if replace_demo else ("active", False)
    assert [(p.status, p.deleted_at is not None) for p in rows] == [expected] * len(demo)


async def test_an_empty_folder_adds_only_what_every_shop_needs(db, tmp_path: Path) -> None:
    summary = await import_scraped_data(db, data_dir=tmp_path, publish=False)

    assert summary == dict.fromkeys(SUMMARY, 0)
    assert await _count(db, BlogCategory) > 0, "base data is seeded first"


# ---------- who commits, and when ----------
async def test_import_leaves_committing_to_its_caller(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=True)

    await db.rollback()

    models = (Category, Brand, Product, Banner, BlogPost, Page, Faq, ImportedItem, HomeSection)
    assert [await _count(db, model) for model in models] == [0] * len(models)


async def test_command_commits_hidden_rows_then_clears_the_caches(
    db, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    seen: list[int] = []

    async def note_committed_products() -> None:
        async with SessionFactory() as other:
            seen.append(await _count(other, Product))

    monkeypatch.setattr(import_scraped, "invalidate_storefront_caches", note_committed_products)

    await import_scraped._run(_write(tmp_path), replace_demo=False)

    assert seen == [3]
    await _assert_all_hidden(db)
    printed = capsys.readouterr().out.splitlines()
    assert printed[-1] == f"Import complete: { {**SUMMARY, 'faqs_upserted': 0} }"


async def test_failing_command_leaves_nothing_behind(
    db, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def never() -> None:
        raise AssertionError("nothing was imported, so there is nothing to clear")

    monkeypatch.setattr(import_scraped, "invalidate_storefront_caches", never)
    broken = _write(tmp_path, products=[SOFT_BRA, {"slug": "no-name", "categories": ["orphan"]}])

    with pytest.raises(KeyError, match="name_en"):
        await import_scraped._run(broken, replace_demo=False)

    assert [await _count(db, model) for model in (Category, Product, Faq, ImportedItem)] == [0] * 4


@pytest.mark.parametrize(
    ("argv", "expected"),
    [
        ([], (import_scraped.BACKEND_DIR / "data" / "scraped", False)),
        (["--replace-demo", "--data-dir", "d"], (Path("d"), True)),
    ],
)
def test_command_line_options_reach_the_import(
    monkeypatch: pytest.MonkeyPatch, argv: list[str], expected: tuple[Path, bool]
) -> None:
    calls: list[tuple[Path, bool]] = []

    async def note_call(data_dir: Path, replace_demo: bool) -> None:
        calls.append((data_dir, replace_demo))

    monkeypatch.setattr(import_scraped, "_run", note_call)
    monkeypatch.setattr(sys, "argv", ["import_scraped", *argv])

    import_scraped.main()

    assert calls == [expected]


# ---------- existing rows an unpublished import must respect ----------
async def test_unpublished_reimport_updates_only_what_shoppers_cannot_see(db, tmp_path: Path) -> None:
    await import_scraped_data(db, data_dir=_write(tmp_path), publish=False)
    await db.execute(update(Page).where(Page.slug == "return-policy").values(is_active=True))
    await db.execute(update(BlogPost).where(BlogPost.slug == "care-guide").values(status="published"))
    await db.execute(update(Product).where(Product.slug == "soft-bra").values(status="active"))
    db.expire_all()

    summary = await import_scraped_data(db, data_dir=_write(tmp_path, **CHANGED), publish=False)

    assert (summary["products_updated"], summary["products_skipped"]) == (1, 1)
    assert await _rows(db, Product.name_en, Product.status, by=Product.id) == [
        ("Soft Bra", "active"),
        ("Plain Panty", "draft"),
        ("Net Top", "draft"),
    ]
    assert (await _rows(db, BlogPost.title, by=BlogPost.id))[0] == ("Care guide",)
    assert (await _rows(db, Page.content_en, by=Page.id))[0] == ("<p>Return it.</p>",)
    assert set(await _rows(db, Category.image_url, by=Category.id)) == {(None,)}
