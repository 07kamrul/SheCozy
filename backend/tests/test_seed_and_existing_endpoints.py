"""Seed additions (public settings, home sections, permissions) and contract checks for existing endpoints."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category
from app.modules.content.models import Setting
from app.modules.notifications.models import Notification
from app.modules.promotions.models import HomeSection
from app.modules.staff import service as staff_service
from app.modules.staff.service import seed_roles
from app.modules.users.models import Permission, Role
from app.modules.users.permissions import DEFAULT_ROLES, PERMISSIONS
from app.seed import PUBLIC_SETTINGS, seed_home_sections, seed_public_settings
from tests.factories import headers_for, make_customer, make_staff

API = "/api/v1"


# ---------- seed ----------
async def test_seed_public_settings_is_idempotent_and_keeps_existing_values(db: AsyncSession) -> None:
    # Arrange
    db.add(Setting(key="whatsapp_number", value="+8801700000001", is_public=True))
    await db.commit()

    # Act
    await seed_public_settings(db)
    await seed_public_settings(db)
    await db.commit()

    # Assert
    rows = {s.key: s for s in (await db.execute(select(Setting))).scalars()}
    assert set(PUBLIC_SETTINGS) <= set(rows)
    assert rows["whatsapp_number"].value == "+8801700000001"
    assert rows["features"].value == {"image_search": True, "compare": True, "messenger_chat": False}
    assert rows["social_login"].value == {"google_client_id": "", "facebook_app_id": ""}
    assert all(rows[k].is_public for k in PUBLIC_SETTINGS)


async def test_public_settings_endpoint_exposes_seeded_keys(client: AsyncClient, db: AsyncSession) -> None:
    await seed_public_settings(db)
    await db.commit()

    data = (await client.get(f"{API}/settings/public")).json()["data"]

    assert data["app_links"] == {"android": "", "ios": ""}
    assert data["social_links"]["facebook"] == ""
    assert data["ga4_measurement_id"] == ""


async def test_seed_home_sections_follows_reference_order_once(db: AsyncSession) -> None:
    # Arrange
    db.add_all(
        [
            Category(slug="bras", name_en="Bras", sort_order=0),
            Category(slug="nightwear", name_en="Nightwear", sort_order=1),
        ]
    )
    await db.flush()
    bras_id = (await db.execute(select(Category.id).where(Category.slug == "bras"))).scalar_one()
    db.add(Category(slug="padded-bra", name_en="Padded Bra", parent_id=bras_id))
    await db.commit()

    # Act
    await seed_home_sections(db)
    await seed_home_sections(db)
    await db.commit()

    # Assert
    rows = (await db.execute(select(HomeSection).order_by(HomeSection.sort_order))).scalars().all()
    summary = [(s.type, s.title_en, s.config) for s in rows]
    assert summary == [
        ("category_tiles", "Top Categories", {}),
        ("product_carousel", "Featured", {"tag": "featured"}),
        ("product_carousel", "Best sellers", {"sort": "best_selling"}),
        ("product_grid", "Bras", {"category": "bras", "limit": 10}),
        ("product_grid", "Nightwear", {"category": "nightwear", "limit": 10}),
        ("more_to_love", "More to Love", {"sort": "best_selling", "limit": 12}),
        ("product_carousel", "New arrivals", {"sort": "newest"}),
    ]


async def test_seed_roles_adds_notifications_send_to_existing_admin_role(db: AsyncSession) -> None:
    db.add(Role(name="admin", permissions=[Permission(code="orders.read")]))
    await db.commit()

    await seed_roles(db)

    admin = (await db.execute(select(Role).where(Role.name == "admin"))).scalar_one()
    assert "notifications.send" in {p.code for p in admin.permissions}


# ---------- existing endpoints the UIs depend on ----------
async def test_my_notifications_exposes_unread_count_and_read_endpoints(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    customer = await make_customer(db)
    db.add_all([Notification(user_id=customer.id, type="t", title=f"N{i}", body="b") for i in range(3)])
    await db.commit()
    headers = headers_for(customer)

    # Act
    before = (await client.get(f"{API}/me/notifications", headers=headers)).json()
    first_id = before["data"][0]["id"]
    read_one = await client.post(f"{API}/me/notifications/{first_id}/read", headers=headers)
    after_one = (await client.get(f"{API}/me/notifications", headers=headers)).json()
    read_all = await client.post(f"{API}/me/notifications/read-all", headers=headers)
    after_all = (await client.get(f"{API}/me/notifications", headers=headers)).json()

    # Assert
    assert before["meta"]["unread"] == 3 and before["meta"]["total"] == 3
    assert read_one.status_code == 200 and read_all.status_code == 200
    assert after_one["meta"]["unread"] == 2
    assert after_one["data"][0]["read_at"] is not None
    assert after_all["meta"]["unread"] == 0


async def test_password_reset_with_otp_allows_login_with_new_password(client: AsyncClient) -> None:
    phone = "01712345678"
    await client.post(
        f"{API}/auth/register", json={"full_name": "Rina", "phone": phone, "password": "old-pass-1"}
    )
    otp = (await client.post(f"{API}/auth/otp/request", json={"phone": phone, "purpose": "reset"})).json()

    res = await client.post(
        f"{API}/auth/password/reset",
        json={"phone": phone, "code": otp["data"]["debug_code"], "new_password": "new-pass-1"},
    )

    assert res.status_code == 200
    login = await client.post(f"{API}/auth/login", json={"identifier": phone, "password": "new-pass-1"})
    assert login.status_code == 200


async def test_my_returns_requires_auth_and_lists_empty(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/me/returns")).status_code == 401

    res = await client.get(f"{API}/me/returns", headers=headers_for(await make_customer(db)))

    assert res.status_code == 200
    assert res.json()["data"] == [] and res.json()["meta"]["total"] == 0


async def test_admin_attribute_defs_crud(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_staff(db, ["products.read", "catalog.write"]))

    created = await client.post(
        f"{API}/admin/attribute-defs", headers=headers, json={"code": "fabric", "name_en": "Fabric"}
    )
    listed = await client.get(f"{API}/admin/attribute-defs", headers=headers)
    patched = await client.patch(
        f"{API}/admin/attribute-defs/{created.json()['data']['id']}",
        headers=headers,
        json={"display": "swatch"},
    )

    assert created.status_code == 201
    assert [a["code"] for a in listed.json()["data"]] == ["fabric"]
    assert patched.json()["data"]["display"] == "swatch"


async def _role_codes(db: AsyncSession, name: str) -> set[str]:
    role = (await db.execute(select(Role).where(Role.name == name))).scalar_one()
    await db.refresh(role)
    return {p.code for p in role.permissions}


async def test_seed_roles_does_not_regrant_permission_removed_by_admin(db: AsyncSession) -> None:
    await seed_roles(db)
    admin = (await db.execute(select(Role).where(Role.name == "admin"))).scalar_one()
    admin.permissions = [p for p in admin.permissions if p.code != "reports.finance"]
    await db.commit()

    await seed_roles(db)

    assert "reports.finance" not in await _role_codes(db, "admin")


async def test_seed_roles_on_fresh_db_grants_every_default(db: AsyncSession) -> None:
    await seed_roles(db)

    for name, codes in DEFAULT_ROLES.items():
        assert await _role_codes(db, name) == codes


async def test_seed_roles_grants_a_newly_added_code_once(
    db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    await seed_roles(db)
    monkeypatch.setattr(staff_service, "PERMISSIONS", (*PERMISSIONS, "newfeature.use"))
    monkeypatch.setitem(staff_service.DEFAULT_ROLES, "admin", {*DEFAULT_ROLES["admin"], "newfeature.use"})

    await seed_roles(db)
    assert "newfeature.use" in await _role_codes(db, "admin")

    admin = (await db.execute(select(Role).where(Role.name == "admin"))).scalar_one()
    admin.permissions = [p for p in admin.permissions if p.code != "newfeature.use"]
    await db.commit()
    await seed_roles(db)

    assert "newfeature.use" not in await _role_codes(db, "admin")
