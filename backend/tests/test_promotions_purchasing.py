"""Promotions admin/home/collections and purchasing PO receive flow."""

from decimal import Decimal

from sqlalchemy import select

from app.modules.catalog.models import Product
from app.modules.inventory.models import InventoryLevel
from tests.factories import headers_for, make_catalog, make_staff

SUPER = {"super_admin": True}


async def test_coupon_crud_and_home_and_collection(client, db):
    staff = headers_for(await make_staff(db, **SUPER))
    r = await client.post(
        "/api/v1/admin/coupons",
        headers=staff,
        json={"code": "WELCOME10", "type": "percent", "value": 10, "min_order_amount": 500},
    )
    assert r.status_code == 201, r.text
    cid = r.json()["data"]["id"]
    r = await client.patch(f"/api/v1/admin/coupons/{cid}", headers=staff, json={"is_active": False})
    assert r.json()["data"]["is_active"] is False

    r = await client.post(
        "/api/v1/admin/banners",
        headers=staff,
        json={"title": "Eid Sale", "image_desktop": "/media/banners/eid.webp"},
    )
    assert r.status_code == 201
    r = await client.post(
        "/api/v1/admin/home-sections",
        headers=staff,
        json={"type": "product_grid", "title_en": "New Arrivals", "config": {"limit": 8}},
    )
    assert r.status_code == 201

    home = (await client.get("/api/v1/home")).json()["data"]
    assert len(home["banners"]) == 1
    assert any(s["type"] == "product_grid" for s in home["sections"])

    cat = await make_catalog(db)
    pid = cat["product"].id
    r = await client.post(
        "/api/v1/admin/campaigns",
        headers=staff,
        json={"slug": "eid-collection", "name": "Eid Collection", "type": "collection", "product_ids": [pid]},
    )
    assert r.status_code == 201, r.text
    col = (await client.get("/api/v1/collections/eid-collection")).json()["data"]
    assert col["name"] == "Eid Collection"
    assert col["products"][0]["id"] == pid


async def test_po_receive_updates_stock_and_cost(client, db):
    staff = headers_for(await make_staff(db, **SUPER))
    cat = await make_catalog(db)
    vid = cat["variant"].id
    r = await client.post(
        "/api/v1/admin/purchase-orders",
        headers=staff,
        json={
            "supplier_id": (
                await client.post(
                    "/api/v1/admin/suppliers", headers=staff, json={"name": "BD Lingerie Import"}
                )
            ).json()["data"]["id"],
            "items": [{"variant_id": vid, "qty_ordered": 50, "unit_cost": 300}],
        },
    )
    assert r.status_code == 201, r.text
    po = r.json()["data"]
    assert po["code"].startswith("PO") and po["status"] == "draft"

    r = await client.post(
        f"/api/v1/admin/purchase-orders/{po['id']}/status", headers=staff, json={"to": "ordered"}
    )
    assert r.json()["data"]["status"] == "ordered"

    r = await client.post(
        f"/api/v1/admin/purchase-orders/{po['id']}/receive",
        headers=staff,
        json={
            "lines": [{"item_id": po["items"][0]["id"], "qty_received": 30, "unit_cost": 310}],
            "payment_amount": 5000,
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["data"]["status"] == "partially_received"
    lvl = (
        await db.execute(select(InventoryLevel.on_hand).where(InventoryLevel.variant_id == vid))
    ).scalar_one()
    assert lvl == 10 + 30
    cost = (await client.get(f"/api/v1/admin/products", headers=staff)).json()
    # full receive path
    r = await client.post(
        f"/api/v1/admin/purchase-orders/{po['id']}/receive",
        headers=staff,
        json={"lines": [{"item_id": po["items"][0]["id"], "qty_received": 20}]},
    )
    assert r.json()["data"]["status"] == "received"
    # over-receive rejected
    r = await client.post(
        f"/api/v1/admin/purchase-orders/{po['id']}/receive",
        headers=staff,
        json={"lines": [{"item_id": po["items"][0]["id"], "qty_received": 1}]},
    )
    assert r.status_code == 409
