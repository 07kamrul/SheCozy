"""Product listing `ids` filter (recently viewed) and product `video_url`."""

from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Product, ProductVariant
from tests.factories import headers_for, make_catalog, make_staff

API = "/api/v1"


async def _extra_product(db: AsyncSession, slug: str, category_id: int, status: str = "active") -> Product:
    product = Product(
        slug=slug,
        name_en=slug.title(),
        primary_category_id=category_id,
        status=status,
        variants=[ProductVariant(sku=f"SKU-{slug}", price=Decimal("500"))],
    )
    db.add(product)
    await db.commit()
    return product


async def test_products_filtered_by_ids_keep_requested_order_and_skip_inactive(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    catalog = await make_catalog(db)
    cat_id = catalog["category"].id
    second = await _extra_product(db, "second-bra", cat_id)
    await _extra_product(db, "unrelated-bra", cat_id)
    draft = await _extra_product(db, "draft-bra", cat_id, status="draft")
    first_id = catalog["product"].id

    # Act
    res = await client.get(f"{API}/products", params={"ids": f"{second.id},{draft.id},{first_id}"})

    # Assert
    assert res.status_code == 200
    body = res.json()
    assert [p["id"] for p in body["data"]] == [second.id, first_id]
    assert body["meta"]["total"] == 2


@pytest.mark.parametrize("ids", ["abc", "1,,2", "1;2", ",".join(str(i) for i in range(1, 52))])
async def test_products_ids_filter_rejects_invalid_values(client: AsyncClient, ids: str) -> None:
    res = await client.get(f"{API}/products", params={"ids": ids})

    assert res.status_code == 422


async def test_admin_sets_video_url_and_storefront_exposes_it(client: AsyncClient, db: AsyncSession) -> None:
    # Arrange
    catalog = await make_catalog(db)
    headers = headers_for(await make_staff(db, ["products.read", "products.write"]))
    product_id = catalog["product"].id
    url = "https://www.youtube.com/watch?v=abc123"

    # Act
    patched = await client.patch(
        f"{API}/admin/products/{product_id}", headers=headers, json={"video_url": url}
    )
    detail = await client.get(f"{API}/products/soft-push-up-bra")

    # Assert
    assert patched.status_code == 200
    assert patched.json()["data"]["video_url"] == url
    assert detail.json()["data"]["video_url"] == url


async def test_admin_create_product_with_video_url(client: AsyncClient, db: AsyncSession) -> None:
    catalog = await make_catalog(db)
    headers = headers_for(await make_staff(db, ["products.read", "products.write"]))

    res = await client.post(
        f"{API}/admin/products",
        headers=headers,
        json={
            "name_en": "Video Bra",
            "primary_category_id": catalog["category"].id,
            "video_url": "https://cdn.example.com/v.mp4",
        },
    )

    assert res.status_code == 201
    assert res.json()["data"]["video_url"] == "https://cdn.example.com/v.mp4"


@pytest.mark.parametrize("url", ["http://insecure.example.com/v.mp4", "javascript:alert(1)", "not a url"])
async def test_admin_rejects_non_https_video_url(client: AsyncClient, db: AsyncSession, url: str) -> None:
    catalog = await make_catalog(db)
    headers = headers_for(await make_staff(db, ["products.read", "products.write"]))

    res = await client.patch(
        f"{API}/admin/products/{catalog['product'].id}", headers=headers, json={"video_url": url}
    )

    assert res.status_code == 422


async def test_admin_can_clear_video_url(client: AsyncClient, db: AsyncSession) -> None:
    catalog = await make_catalog(db)
    headers = headers_for(await make_staff(db, ["products.read", "products.write"]))
    pid = catalog["product"].id
    await client.patch(f"{API}/admin/products/{pid}", headers=headers, json={"video_url": "https://x.io/v"})

    res = await client.patch(f"{API}/admin/products/{pid}", headers=headers, json={"video_url": None})

    assert res.json()["data"]["video_url"] is None
