"""Staff actions on money, campaigns, orders and the catalogue leave an entry in the audit log."""

import asyncio

import pytest
from sqlalchemy import func, select

from app.modules.catalog import admin_router
from app.modules.orders.models import Payment, Shipment
from app.modules.users.models import AuditLog
from tests.factories import headers_for, make_catalog, make_locations, make_staff
from tests.factories_extra import make_order

ADMIN = "/api/v1/admin"


@pytest.fixture
async def staff(db):
    return await make_staff(db, super_admin=True)


@pytest.fixture
async def shop(db) -> dict:
    return {"locations": await make_locations(db), "variant": (await make_catalog(db))["variant"]}


async def _entries(db) -> list[AuditLog]:
    return list((await db.execute(select(AuditLog).order_by(AuditLog.id))).scalars())


async def test_payment_recorded_by_hand(client, db, staff, shop):
    order = await make_order(db, **shop, status="confirmed")
    body = {"method": "cash", "amount": "200", "txn_id": "T1"}

    saved = await client.post(f"{ADMIN}/orders/{order.code}/payments", json=body, headers=headers_for(staff))

    assert saved.status_code == 201, saved.text
    (entry,) = await _entries(db)
    assert (entry.actor_id, entry.action, entry.entity_type) == (staff.id, "payment_record", "order")
    assert entry.entity_id == order.code
    assert entry.after == {"method": "cash", "amount": "200", "txn_id": "T1"}


async def test_phone_order(client, db, staff, shop):
    body = {
        "customer": {"name": "Test Buyer", "phone": "01712345678"},
        "address": {"area_id": shop["locations"]["inside_area"], "address_line": "House 1, Road 2"},
        "payment_method": "cod",
        "source": "admin_phone",
        "items": [{"variant_id": shop["variant"].id, "qty": 1}],
    }

    placed = await client.post(f"{ADMIN}/orders", json=body, headers=headers_for(staff))

    assert placed.status_code == 201, placed.text
    (entry,) = await _entries(db)
    assert (entry.actor_id, entry.action, entry.entity_type) == (staff.id, "create", "order")
    assert entry.entity_id == placed.json()["data"]["code"]
    assert "1712345678" not in str(entry.after)


async def test_campaign_changes(client, db, staff, shop):
    headers = headers_for(staff)
    product_id = shop["variant"].product_id

    made = await client.post(f"{ADMIN}/campaigns", json={"slug": "eid-deal", "name": "Eid"}, headers=headers)
    url = f"{ADMIN}/campaigns/{made.json()['data']['id']}"
    changed = await client.patch(url, json={"name": "Eid deal"}, headers=headers)

    assert (made.status_code, changed.status_code) == (201, 200)
    created, updated = await _entries(db)
    assert [e.action for e in (created, updated)] == ["create", "update"]
    assert {e.entity_type for e in (created, updated)} == {"campaigns"}
    assert created.after["slug"] == "eid-deal"
    assert updated.after == {"name": "Eid deal"}

    added = await client.post(f"{url}/products", params={"product_id": product_id}, headers=headers)
    assert added.status_code == 201, added.text
    assert (await _entries(db))[-1].after == {"product_id": product_id, "discount_percent": None}


async def test_catalogue_sync_started_by_hand(client, db, staff, monkeypatch, tmp_path):
    script = tmp_path / "sync.sh"
    script.write_text("exit 0\n")
    monkeypatch.setattr(admin_router, "_sync_script_path", lambda: script)

    started = await client.post(f"{ADMIN}/catalog-sync/trigger", headers=headers_for(staff))

    assert started.status_code == 202, started.text
    (entry,) = await _entries(db)
    assert (entry.actor_id, entry.action) == (staff.id, "catalog_sync")
    assert entry.after == {"update_existing": False}


async def test_two_uploads_of_a_courier_list_record_its_money_once(client, db, staff, shop):
    order = await make_order(db, **shop, status="delivered")
    db.add(Shipment(order_id=order.id, courier="manual", consignment_id="C1", cod_amount=order.grand_total))
    await db.commit()
    line = {"consignment_id": "C1", "amount": str(order.grand_total), "reference": "R1"}

    answers = await asyncio.gather(*(
        client.post(f"{ADMIN}/shipments/remittances", json={"items": [line]}, headers=headers_for(staff))
        for _ in range(4)
    ))

    assert [a.status_code for a in answers] == [200] * 4, [a.text for a in answers]
    assert (await db.execute(select(func.count()).select_from(Payment))).scalar_one() == 1
