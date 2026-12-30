"""Trending and Top selling show only products that customers have really received."""

from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category, Product, ProductVariant
from tests.factories import make_catalog

API = "/api/v1"


async def _two_products(db: AsyncSession, sold_count: int) -> None:
    """The product being viewed, and one from another category that was sold `sold_count` times."""
    await make_catalog(db)
    other = Category(slug="nightwear", name_en="Nightwear")
    db.add(other)
    await db.flush()
    db.add(
        Product(
            slug="soft-nighty",
            name_en="Soft Nighty",
            primary_category_id=other.id,
            status="active",
            sold_count=sold_count,
            variants=[ProductVariant(sku="NIGHTY", price=Decimal("900"))],
        )
    )
    await db.execute(update(Product).where(Product.slug == "soft-push-up-bra").values(sold_count=0))
    await db.commit()


@pytest.mark.parametrize(("sold_count", "shown"), [(0, []), (3, ["soft-nighty"])])
async def test_sold_filter_lists_only_products_customers_received(
    client: AsyncClient, db: AsyncSession, sold_count: int, shown: list[str]
) -> None:
    await _two_products(db, sold_count)

    trending = (await client.get(f"{API}/products", params={"sort": "best_selling", "sold": True})).json()
    everything = (await client.get(f"{API}/products", params={"sort": "best_selling"})).json()

    assert [p["slug"] for p in trending["data"]] == shown
    assert (trending["meta"]["total"], everything["meta"]["total"]) == (len(shown), 2)


@pytest.mark.parametrize(("sold_count", "shown"), [(0, []), (3, ["soft-nighty"])])
async def test_top_selling_leaves_out_products_nobody_received(
    client: AsyncClient, db: AsyncSession, sold_count: int, shown: list[str]
) -> None:
    await _two_products(db, sold_count)

    data = (await client.get(f"{API}/products/soft-push-up-bra/related")).json()["data"]

    assert [p["slug"] for p in data["top_selling"]] == shown
