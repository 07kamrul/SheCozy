"""The demo catalogue that `python -m app.seed` gives a new shop."""

from collections.abc import Awaitable, Callable
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import seed
from app.core.db import SessionFactory
from app.modules.catalog.models import (
    Attribute,
    AttributeValue,
    Category,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
)
from app.modules.catalog.size_charts import CHART, CHART_NAME
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.seed import _seed_catalog

BRAS = ["padded-bra", "strapless-bra", "push-up-bra", "silicon-bra", "minimizer-bra", "sports-bra"]
TOP_CATEGORIES = [
    *("all-type-bra", "bra-panty-set", "panty", "tops", "nightwear", "intimate-outfit", "shapewear"),
    *("bikini-set", "stocking", "body-suit", "accessories"),
]


async def _rows(db: AsyncSession, *columns: Any, by: Any) -> list[tuple]:
    await db.flush()
    return [tuple(row) for row in await db.execute(select(*columns).order_by(by))]


async def test_demo_categories_are_a_two_level_tree(db: AsyncSession) -> None:
    await _seed_catalog(db)

    c = Category
    rows = await _rows(db, c.slug, c.parent_id, c.sort_order, c.is_featured, by=c.id)
    assert rows == [
        *[(slug, None, order, True) for order, slug in enumerate(TOP_CATEGORIES)],
        *[(slug, 1, order, True) for order, slug in enumerate([*BRAS, "nursing-bra", "cotton-bra"])],
        *[(slug, 3, order, True) for order, slug in enumerate(["cotton-panty", "lace-panty"])],
        *[(slug, 5, order, True) for order, slug in enumerate(["nighty", "two-piece-set"])],
    ]
    names = await _rows(db, c.name_en, c.name_bn, by=c.id)
    assert (names[0], names[1], names[-1]) == (
        ("Bras", "ব্রা"),
        ("Bra Panty Set", "ব্রা প্যান্টি সেট"),
        ("Two Piece Set", "টু পিস সেট"),
    )


async def test_demo_products_can_be_bought_in_every_size_and_colour(db: AsyncSession) -> None:
    await _seed_catalog(db)

    p, v, s = Product, ProductVariant, InventoryLevel
    texts = (p.short_description, p.description_html)
    products = await _rows(db, p.slug, p.name_en, *texts, p.status, p.tags, p.size_chart_id, by=p.id)
    names = {
        "everyday-padded-bra": "Everyday Comfort Padded Bra",
        "push-up-bra-classic": "Classic Push Up Bra",
        "cotton-bra-panty-set": "Cotton Bra & Panty Set",
        "lace-nighty-free-size": "Lace Detail Nighty - Free Size",
    }
    assert products == [
        (
            *(slug, name, f"{name} - comfortable, quality assured."),
            *(f"<p>{name} - comfortable, quality assured.</p>", "active", ["new"], 1),
        )
        for slug, name in names.items()
    ]
    skus = await _rows(db, v.sku, v.price, v.compare_at_price, by=v.id)
    first, second = (Decimal("550.00"), Decimal("750.00")), (Decimal("690.00"), Decimal("950.00"))
    assert skus[:10] == [
        *[(f"SC-1-{size}-{color}", *first) for size in (32, 34, 36) for color in ("BLA", "NUD")],
        *[(f"SC-2-{size}-{color}", *second) for size in (34, 36) for color in ("BLA", "PIN")],
    ]
    assert [sku for sku, _, _ in skus[10:]] == [
        *[f"SC-3-{size}-{color}" for size in (34, 36, 38) for color in ("MAR", "SKY")],
        *["SC-4-FR-MAR", "SC-4-FR-BLA"],
    ]
    assert await _rows(db, s.warehouse_id, s.on_hand, s.reserved, by=s.variant_id) == [(1, 25, 0)] * 18


async def test_demo_products_have_a_category_a_picture_and_options(db: AsyncSession) -> None:
    await _seed_catalog(db)
    db.expire_all()

    products = (await db.execute(select(Product).order_by(Product.id))).scalars().all()
    shown = [([c.slug for c in p.categories], p.primary_category_id == p.categories[0].id) for p in products]
    assert shown == [([slug], True) for slug in ("padded-bra", "push-up-bra", "bra-panty-set", "nighty")]
    i = ProductImage
    assert await _rows(db, i.url, i.alt, i.sort_order, by=i.id) == [
        (f"/media/seed/{p.slug}.webp", p.name_en, 0) for p in products
    ]
    assert [v.label for v in products[3].variants] == ["Free Size / Maroon", "Free Size / Black"]
    assert [v.label_bn for v in products[3].variants] == ["ফ্রি সাইজ / মেরুন", "ফ্রি সাইজ / কালো"]
    a = AttributeValue
    assert await _rows(db, a.value, a.label_en, by=a.id) == [
        (value, value)
        for value in (
            *("32", "34", "36", "38", "40", "Free Size"),
            *("Black", "White", "Nude", "Pink", "Maroon", "Sky Blue"),
        )
    ]
    assert await _rows(db, SizeChart.name, SizeChart.content, by=SizeChart.id) == [(CHART_NAME, CHART)]
    assert await _rows(db, Warehouse.code, Warehouse.is_default, by=Warehouse.id) == [("MAIN", True)]


async def test_a_shop_that_has_a_category_gets_no_demo_catalogue(db: AsyncSession) -> None:
    db.add(Category(slug="my-own", name_en="My own"))
    await db.flush()

    await _seed_catalog(db)

    counts = [
        (await db.execute(select(func.count()).select_from(model))).scalar_one()
        for model in (Category, Product, Warehouse, AttributeValue)
    ]
    assert counts == [1, 0, 0, 0]


async def test_the_seed_command_saves_everything_and_can_run_twice(
    db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    await seed.main()
    await seed.main()

    first, second = [line for line in capsys.readouterr().out.splitlines() if line.startswith("seeded:")]
    assert first == second
    assert "'categories': 23, 'products': 4, 'product_variants': 18" in first
    async with SessionFactory() as other:
        assert (await other.execute(select(func.count()).select_from(Product))).scalar_one() == 4


async def test_the_base_only_seed_adds_no_demo_catalogue(
    db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    await seed.main(base_only=True)

    assert "'categories': 0, 'products': 0, 'product_variants': 0" in capsys.readouterr().out


async def test_what_the_seed_changed_shows_at_once(monkeypatch: pytest.MonkeyPatch, db: AsyncSession) -> None:
    cleared: list[str] = []

    def note(name: str) -> Callable[[], Awaitable[None]]:
        async def clear() -> None:
            async with SessionFactory() as other:  # a change that is not saved yet would be cached again
                assert (await other.execute(select(func.count()).select_from(Attribute))).scalar_one() == 2
            cleared.append(name)

        return clear

    for name in ("invalidate_catalog_cache", "invalidate_content_cache", "invalidate_location_cache"):
        monkeypatch.setattr(seed, name, note(name))

    await seed.main(base_only=True)

    assert cleared == ["invalidate_catalog_cache", "invalidate_content_cache", "invalidate_location_cache"]
