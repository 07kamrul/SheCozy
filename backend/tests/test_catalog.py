from datetime import UTC, datetime, timedelta
from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Attribute, AttributeValue, Category, Product, ProductVariant
from app.modules.promotions.models import Campaign, CampaignProduct
from tests.factories import headers_for, make_catalog, make_staff


async def test_category_tree_nests_children(client: AsyncClient, db: AsyncSession) -> None:
    parent = Category(slug="bra", name_en="Bra")
    db.add(parent)
    await db.flush()
    db.add(Category(slug="padded-bra", name_en="Padded Bra", parent_id=parent.id))
    await db.commit()
    tree = (await client.get("/api/v1/categories")).json()["data"]
    assert tree[0]["slug"] == "bra"
    assert tree[0]["children"][0]["slug"] == "padded-bra"


async def test_product_listing_filters_and_facets(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    res = (await client.get("/api/v1/products", params={"category": "push-up-bra"})).json()
    assert res["meta"]["total"] == 1
    card = res["data"][0]
    assert card["slug"] == "soft-push-up-bra" and card["in_stock"] is True
    sizes = {f["value"] for f in res["meta"]["facets"]["attributes"]["size"]}
    assert sizes == {"34", "36"}
    none = (await client.get("/api/v1/products", params={"size": "40"})).json()
    assert none["meta"]["total"] == 0
    priced = (await client.get("/api/v1/products", params={"price_max": "500"})).json()
    assert priced["meta"]["total"] == 0
    searched = (await client.get("/api/v1/products", params={"q": "push"})).json()
    assert searched["meta"]["total"] == 1


async def test_products_can_be_listed_from_the_oldest(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    now = datetime.now(UTC)
    cat["product"].published_at = now - timedelta(days=2)
    for slug, published_at in (("new", now), ("middle", now - timedelta(days=1)), ("undated", None)):
        product = Product(slug=slug, name_en=slug, primary_category_id=cat["category"].id, status="active",
                          published_at=published_at)
        product.variants = [ProductVariant(sku=f"SC-{slug}", price=Decimal("400"))]
        db.add(product)
    await db.commit()
    rows = (await client.get("/api/v1/products", params={"sort": "oldest"})).json()["data"]
    assert [row["slug"] for row in rows] == ["soft-push-up-bra", "middle", "new", "undated"]


async def test_product_detail_shows_variant_availability(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db, stock=4)
    data = (await client.get("/api/v1/products/soft-push-up-bra")).json()["data"]
    by_sku = {v["sku"]: v for v in data["variants"]}
    assert by_sku["SC-PU-34-BLK"]["available"] == 4
    assert by_sku["SC-PU-36-BLK"]["in_stock"] is False
    assert [a["code"] for a in data["attributes"]] == ["size", "color"]
    assert (await client.get("/api/v1/products/missing")).status_code == 404


async def test_campaign_discount_applies_to_price(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db, price="1000")
    camp = Campaign(slug="flash", name="Flash", products=[CampaignProduct(product_id=cat["product"].id,
                                                                         discount_percent=Decimal("20"))])
    db.add(camp)
    await db.commit()
    card = (await client.get("/api/v1/products")).json()["data"][0]
    assert Decimal(card["price"]) == Decimal("800") and card["discount_percent"] == 20


async def test_admin_creates_product_with_variants_and_stock(client: AsyncClient, db: AsyncSession) -> None:
    staff = await make_staff(db, ["products.read", "products.write"])
    cat = Category(slug="panty", name_en="Panty")
    size = Attribute(code="size", name_en="Size")
    db.add_all([cat, size])
    await db.flush()
    m, lg = AttributeValue(attribute_id=size.id, value="M", label_en="M"), AttributeValue(
        attribute_id=size.id, value="L", label_en="L")
    db.add_all([m, lg])
    await db.commit()
    body = {"name_en": "Seamless Brief", "primary_category_id": cat.id, "status": "active",
            "images": [{"url": "http://img/1.webp"}],
            "variants": [{"price": "350", "value_ids": [m.id], "opening_stock": 5}]}
    res = await client.post("/api/v1/admin/products", json=body, headers=headers_for(staff))
    assert res.status_code == 201, res.text
    product = res.json()["data"]
    assert product["slug"] == "seamless-brief" and product["total_stock"] == 5
    gen = await client.post(
        f"/api/v1/admin/products/{product['id']}/variants/generate",
        headers=headers_for(staff),
        json={"value_ids_by_attribute": {"size": [m.id, lg.id]}, "price": "350"},
    )
    assert len(gen.json()["data"]["variants"]) == 2
    listed = (await client.get("/api/v1/products?category=panty")).json()
    assert listed["meta"]["total"] == 1


async def test_admin_product_endpoints_require_permission(client: AsyncClient, db: AsyncSession) -> None:
    staff = await make_staff(db, ["orders.read"])
    assert (await client.get("/api/v1/admin/products", headers=headers_for(staff))).status_code == 403
    assert (await client.get("/api/v1/admin/products")).status_code == 401


async def test_inventory_adjustment_and_ledger(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db, stock=2)
    staff = await make_staff(db, ["inventory.read", "inventory.write"])
    vid = cat["variant"].id
    res = await client.post(
        "/api/v1/admin/inventory/adjustments",
        headers=headers_for(staff),
        json={"variant_id": vid, "qty_delta": -1, "type": "damage", "reason": "Torn strap"},
    )
    assert res.json()["data"]["on_hand"] == 1
    too_much = await client.post("/api/v1/admin/inventory/adjustments", headers=headers_for(staff),
                                 json={"variant_id": vid, "qty_delta": -5, "reason": "count fix"})
    assert too_much.status_code == 409
    moves = (
        await client.get(f"/api/v1/admin/inventory/movements?variant_id={vid}", headers=headers_for(staff))
    ).json()
    assert moves["data"][0]["type"] == "damage"
    low = (await client.get("/api/v1/admin/inventory?low_stock=true", headers=headers_for(staff))).json()
    assert low["meta"]["total"] == 2


async def test_stock_alert_subscription(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    res = await client.post("/api/v1/products/soft-push-up-bra/stock-alerts",
                            json={"variant_id": cat["oos_variant"].id, "phone": "01811111111"})
    assert res.status_code == 201
    bad = await client.post("/api/v1/products/soft-push-up-bra/stock-alerts", json={"variant_id": 9999})
    assert bad.status_code == 404
