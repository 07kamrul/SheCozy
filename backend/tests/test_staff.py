"""Staff admin: permissions, roles, staff users, customers, blocklist, audit logs and role seeding."""

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.models import CustomerBlocklist
from app.modules.staff.service import seed_roles
from app.modules.users.models import AuditLog, Permission, Role, User
from app.modules.users.permissions import DEFAULT_ROLES, PERMISSIONS
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_named_staff, make_order

API = "/api/v1"


async def _super(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


# --- Permissions & roles ---
async def test_permissions_list_requires_users_read(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.get(f"{API}/admin/permissions")).status_code == 401
    reader = await make_staff(db, ["users.read"])
    res = await client.get(f"{API}/admin/permissions", headers=headers_for(reader))
    assert res.json()["data"] == list(PERMISSIONS)
    other = await make_named_staff(db, "orders_only", ["orders.read"])
    assert (await client.get(f"{API}/admin/permissions", headers=headers_for(other))).status_code == 403


async def test_role_crud_and_validation(client: AsyncClient, db: AsyncSession) -> None:
    h = await _super(db)
    body = {"name": "packer", "description": "Packs orders", "permissions": ["orders.read", "orders.read"]}
    res = await client.post(f"{API}/admin/roles", json=body, headers=h)
    assert res.status_code == 201, res.text
    role = res.json()["data"]
    assert role["permissions"] == ["orders.read"]
    assert (await client.post(f"{API}/admin/roles", json=body, headers=h)).status_code == 409
    bad = await client.post(f"{API}/admin/roles", json={"name": "x2", "permissions": ["nuke.all"]}, headers=h)
    assert bad.status_code == 422
    upd = await client.patch(
        f"{API}/admin/roles/{role['id']}",
        json={"permissions": ["orders.read", "shipping.read"], "description": "Ship"},
        headers=h,
    )
    assert upd.json()["data"]["permissions"] == ["orders.read", "shipping.read"]
    assert (await client.get(f"{API}/admin/roles/{role['id']}", headers=h)).json()["data"][
        "description"
    ] == "Ship"
    names = [r["name"] for r in (await client.get(f"{API}/admin/roles", headers=h)).json()["data"]]
    assert "packer" in names and "super_admin" in names
    assert (await client.delete(f"{API}/admin/roles/{role['id']}", headers=h)).status_code == 200
    assert (await client.get(f"{API}/admin/roles/{role['id']}", headers=h)).status_code == 404


async def test_super_admin_role_is_protected(client: AsyncClient, db: AsyncSession) -> None:
    h = await _super(db)
    sa = (await db.execute(select(Role).where(Role.name == "super_admin"))).scalar_one()
    upd = await client.patch(f"{API}/admin/roles/{sa.id}", json={"description": "x"}, headers=h)
    assert upd.status_code == 403 and upd.json()["error"]["code"] == "ROLE_PROTECTED"
    assert (await client.delete(f"{API}/admin/roles/{sa.id}", headers=h)).status_code == 403
    dup = await client.post(f"{API}/admin/roles", json={"name": "super_admin"}, headers=h)
    assert dup.status_code == 403


async def test_role_in_use_cannot_be_deleted(client: AsyncClient, db: AsyncSession) -> None:
    staff = await make_named_staff(db, "busy_role", ["orders.read"])
    h = await _super(db)
    res = await client.delete(f"{API}/admin/roles/{staff.roles[0].id}", headers=h)
    assert res.status_code == 409 and res.json()["error"]["code"] == "ROLE_IN_USE"


async def test_roles_write_requires_users_write(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, ["users.read"]))
    assert (await client.post(f"{API}/admin/roles", json={"name": "abc"}, headers=h)).status_code == 403


# --- Staff users ---
async def test_staff_user_crud_never_returns_password_hash(client: AsyncClient, db: AsyncSession) -> None:
    admin = await make_named_staff(db, "user_admin", ["users.read", "users.write"])
    h = headers_for(admin)
    role = (
        await client.post(
            f"{API}/admin/roles", json={"name": "support_x", "permissions": ["orders.read"]}, headers=h
        )
    ).json()["data"]
    body = {
        "email": "new.staff@shecozy.com.bd",
        "password": "very-secret-1",
        "full_name": "New Staff",
        "role_ids": [role["id"]],
    }
    res = await client.post(f"{API}/admin/users", json=body, headers=h)
    assert res.status_code == 201, res.text
    created = res.json()["data"]
    assert "password_hash" not in res.text and "very-secret-1" not in res.text
    assert created["permissions"] == ["orders.read"]
    assert (await client.post(f"{API}/admin/users", json=body, headers=h)).json()["error"][
        "code"
    ] == "EMAIL_TAKEN"

    login = await client.post(
        f"{API}/admin/auth/login",
        json={"identifier": "new.staff@shecozy.com.bd", "password": "very-secret-1"},
    )
    assert login.status_code == 200

    upd = await client.patch(
        f"{API}/admin/users/{created['id']}",
        json={"status": "blocked", "password": "another-pass-2", "role_ids": []},
        headers=h,
    )
    assert upd.json()["data"]["status"] == "blocked" and upd.json()["data"]["roles"] == []
    listing = await client.get(
        f"{API}/admin/users", params={"q": "new.staff", "status": "blocked"}, headers=h
    )
    assert listing.json()["meta"]["total"] == 1
    assert (await client.get(f"{API}/admin/users/{created['id']}", headers=h)).status_code == 200
    assert (await client.delete(f"{API}/admin/users/{created['id']}", headers=h)).status_code == 200
    assert (await client.get(f"{API}/admin/users/{created['id']}", headers=h)).status_code == 404
    audit = (await db.execute(select(AuditLog).where(AuditLog.entity_type == "staff_users"))).scalars().all()
    assert audit and all("password" not in (a.after or {}) for a in audit)


async def test_staff_user_validation_and_invalid_roles(client: AsyncClient, db: AsyncSession) -> None:
    h = await _super(db)
    short = {"email": "a@shecozy.com.bd", "password": "short", "full_name": "Abc"}
    assert (await client.post(f"{API}/admin/users", json=short, headers=h)).status_code == 422
    bad_role = {
        "email": "a@shecozy.com.bd",
        "password": "long-enough-1",
        "full_name": "Abc",
        "role_ids": [999],
    }
    res = await client.post(f"{API}/admin/users", json=bad_role, headers=h)
    assert res.json()["error"]["code"] == "INVALID_ROLE"
    customer = await make_customer(db)
    assert (await client.get(f"{API}/admin/users/{customer.id}", headers=h)).status_code == 404


async def test_non_super_admin_cannot_grant_or_modify_super_admin(
    client: AsyncClient, db: AsyncSession
) -> None:
    root = await make_staff(db, super_admin=True)
    admin = await make_named_staff(db, "user_admin", ["users.read", "users.write"])
    h = headers_for(admin)
    sa_role = next(r for r in root.roles if r.name == "super_admin")
    body = {
        "email": "x@shecozy.com.bd",
        "password": "long-enough-1",
        "full_name": "Xyz",
        "role_ids": [sa_role.id],
    }
    assert (await client.post(f"{API}/admin/users", json=body, headers=h)).status_code == 403
    assert (
        await client.patch(f"{API}/admin/users/{root.id}", json={"full_name": "Hacked"}, headers=h)
    ).status_code == 403
    assert (await client.delete(f"{API}/admin/users/{root.id}", headers=h)).status_code == 403


async def test_staff_cannot_lock_themselves_out(client: AsyncClient, db: AsyncSession) -> None:
    root = await make_staff(db, super_admin=True)
    h = headers_for(root)
    res = await client.patch(f"{API}/admin/users/{root.id}", json={"status": "blocked"}, headers=h)
    assert res.json()["error"]["code"] == "SELF_CHANGE_FORBIDDEN"
    assert (await client.delete(f"{API}/admin/users/{root.id}", headers=h)).status_code == 403
    ok_res = await client.patch(f"{API}/admin/users/{root.id}", json={"full_name": "Root User"}, headers=h)
    assert ok_res.json()["data"]["full_name"] == "Root User"


# --- Customers ---
async def _customer_with_orders(db: AsyncSession) -> User:
    loc = await make_locations(db)
    cat = await make_catalog(db)
    customer = await make_customer(db)
    await make_order(db, locations=loc, variant=cat["variant"], user_id=customer.id)
    await make_order(db, locations=loc, variant=cat["variant"], status="returned")  # guest order, same phone
    await make_order(db, locations=loc, variant=cat["variant"], status="pending", user_id=customer.id)
    return customer


async def test_customer_search_stats_and_phone_masking(client: AsyncClient, db: AsyncSession) -> None:
    await _customer_with_orders(db)
    masked_staff = await make_named_staff(db, "cust_reader", ["customers.read"])
    res = await client.get(f"{API}/admin/customers", params={"q": "01711"}, headers=headers_for(masked_staff))
    row = res.json()["data"][0]
    assert row["phone"] == "017******11"
    assert row["orders_count"] == 3 and row["delivered_count"] == 1 and row["refused_count"] == 1
    assert row["total_spent"] == "720.00" and row["last_order_at"] is not None

    phone_staff = await make_named_staff(db, "cust_phone", ["customers.read", "customers.view_phone"])
    res = await client.get(
        f"{API}/admin/customers", params={"q": "Customer"}, headers=headers_for(phone_staff)
    )
    assert res.json()["data"][0]["phone"] == "+8801711111111"
    none = await client.get(f"{API}/admin/customers", params={"q": "zzz"}, headers=headers_for(phone_staff))
    assert none.json()["meta"]["total"] == 0


async def test_customer_detail_and_block_with_audit(client: AsyncClient, db: AsyncSession) -> None:
    customer = await _customer_with_orders(db)
    root = await make_staff(db, super_admin=True)
    h = headers_for(root)
    detail = (await client.get(f"{API}/admin/customers/{customer.id}", headers=h)).json()["data"]
    assert detail["phone"] == "+8801711111111" and len(detail["recent_orders"]) == 3
    res = await client.patch(
        f"{API}/admin/customers/{customer.id}", json={"status": "blocked", "note": "Fraud"}, headers=h
    )
    assert res.json()["data"]["status"] == "blocked"
    logs = await client.get(
        f"{API}/admin/audit-logs", params={"entity_type": "users", "actor_id": root.id}, headers=h
    )
    assert logs.json()["meta"]["total"] == 1
    assert logs.json()["data"][0]["after"] == {"status": "blocked"}
    assert (await client.get(f"{API}/admin/customers/99999", headers=h)).status_code == 404
    bad = await client.patch(f"{API}/admin/customers/{customer.id}", json={"status": "vip"}, headers=h)
    assert bad.status_code == 422


async def test_customer_write_requires_permission(client: AsyncClient, db: AsyncSession) -> None:
    customer = await make_customer(db)
    reader = await make_staff(db, ["customers.read"])
    res = await client.patch(
        f"{API}/admin/customers/{customer.id}", json={"status": "blocked"}, headers=headers_for(reader)
    )
    assert res.status_code == 403
    assert (await client.get(f"{API}/admin/customers")).status_code == 401


# --- Blocklist ---
async def test_blocklist_normalizes_phone_and_requires_orders_risk(
    client: AsyncClient, db: AsyncSession
) -> None:
    risk = headers_for(await make_staff(db, ["orders.risk"]))
    res = await client.post(
        f"{API}/admin/blocklist", json={"phone": "01812-345678", "reason": "Fake orders"}, headers=risk
    )
    assert res.status_code == 201 and res.json()["data"]["phone"] == "+8801812345678"
    dup = await client.post(
        f"{API}/admin/blocklist", json={"phone": "+8801812345678", "reason": "Again"}, headers=risk
    )
    assert dup.status_code == 409
    bad = await client.post(f"{API}/admin/blocklist", json={"phone": "12345", "reason": "Nope"}, headers=risk)
    assert bad.status_code == 422
    count = (await db.execute(select(func.count()).select_from(CustomerBlocklist))).scalar_one()
    assert count == 1
    other = headers_for(await make_named_staff(db, "no_risk", ["orders.read"]))
    assert (await client.get(f"{API}/admin/blocklist", headers=other)).status_code == 403


# --- Audit logs ---
async def test_audit_logs_require_audit_read(client: AsyncClient, db: AsyncSession) -> None:
    h = headers_for(await make_staff(db, ["users.read"]))
    assert (await client.get(f"{API}/admin/audit-logs", headers=h)).status_code == 403
    auditor = headers_for(await make_named_staff(db, "auditor", ["audit.read"]))
    res = await client.get(f"{API}/admin/audit-logs", params={"action": "none"}, headers=auditor)
    assert res.status_code == 200 and res.json()["meta"]["total"] == 0


# --- Seeding ---
async def test_seed_roles_is_idempotent_and_keeps_existing(db: AsyncSession) -> None:
    await make_staff(db, super_admin=True)  # pre-existing super_admin role without permissions
    await seed_roles(db)
    await seed_roles(db)
    perm_count = (await db.execute(select(func.count()).select_from(Permission))).scalar_one()
    assert perm_count == len(PERMISSIONS)
    roles = {r.name: r for r in (await db.execute(select(Role))).scalars()}
    assert set(DEFAULT_ROLES) <= set(roles)
    for name, codes in DEFAULT_ROLES.items():
        await db.refresh(roles[name])
        assert {p.code for p in roles[name].permissions} == codes
