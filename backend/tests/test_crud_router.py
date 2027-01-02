"""The admin list/get/create/update/delete routes that app.core.crud builds for simple resources."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import crud_router
from app.core.db import SessionFactory
from app.core.errors import register_exception_handlers
from app.modules.catalog.models import Brand, Category, Product
from app.modules.catalog.schemas import BrandIn, BrandOut, BrandUpdate
from app.modules.users.models import AuditLog
from tests.factories import headers_for, make_staff
from tests.factories_extra import make_named_staff

API = "/api/v1/admin"
GUDDI = {"slug": "guddi", "name": "Guddi"}


@pytest.fixture
async def admin(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


async def _add_brands(db: AsyncSession, *names: str) -> list[Brand]:
    brands = [Brand(slug=name.lower(), name=name) for name in names]
    for brand in brands:
        db.add(brand)
        await db.flush()
    await db.commit()
    return brands


async def _audit(db: AsyncSession) -> list[tuple]:
    a = AuditLog
    rows = await db.execute(select(a.action, a.entity_type, a.entity_id, a.before, a.after).order_by(a.id))
    return [tuple(row) for row in rows]


# ---------- reading ----------
async def test_list_is_searched_sorted_and_paged(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str]
) -> None:
    await _add_brands(db, "Trylo", "Juliet", "Guddi", "Trendy")

    everything = (await client.get(f"{API}/brands", headers=admin)).json()
    found = (await client.get(f"{API}/brands", params={"q": "tr"}, headers=admin)).json()
    second = (await client.get(f"{API}/brands", params={"limit": 3, "page": 2}, headers=admin)).json()

    assert [b["name"] for b in everything["data"]] == ["Guddi", "Juliet", "Trendy", "Trylo"]
    assert [b["name"] for b in found["data"]] == ["Trendy", "Trylo"] and found["meta"]["total"] == 2
    assert [b["name"] for b in second["data"]] == ["Trylo"]
    assert second["meta"] == {"page": 2, "limit": 3, "total": 4, "facets": None}


async def test_list_without_its_own_order_shows_the_newest_first(
    client: AsyncClient, admin: dict[str, str]
) -> None:
    for name in ("Small", "Large"):
        await client.post(f"{API}/size-charts", json={"name": name, "content": {}}, headers=admin)

    rows = (await client.get(f"{API}/size-charts", headers=admin)).json()["data"]

    assert [row["name"] for row in rows] == ["Large", "Small"]


async def test_a_resource_without_search_fields_ignores_the_search_text(
    client: AsyncClient, admin: dict[str, str]
) -> None:
    await client.post(f"{API}/attribute-defs", json={"code": "fabric", "name_en": "Fabric"}, headers=admin)

    rows = (await client.get(f"{API}/attribute-defs", params={"q": "nothing"}, headers=admin)).json()["data"]

    assert [row["code"] for row in rows] == ["fabric"]


async def test_get_one_or_404(client: AsyncClient, db: AsyncSession, admin: dict[str, str]) -> None:
    [brand] = await _add_brands(db, "Guddi")

    found = await client.get(f"{API}/brands/{brand.id}", headers=admin)

    assert found.json()["data"] == {"id": brand.id, **GUDDI, "logo_url": None, "is_active": True}
    for method, body in (("GET", None), ("PATCH", {"name": "X"}), ("DELETE", None)):
        missing = await client.request(method, f"{API}/brands/999", json=body, headers=admin)
        assert (missing.status_code, missing.json()["error"]) == (
            404,
            {
                "code": "NOT_FOUND",
                "message": "admin-brands not found",
                "message_bn": None,
                "details": {},
            },
        )


# ---------- writing ----------
async def test_changes_are_written_to_the_audit_log(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str]
) -> None:
    created = await client.post(f"{API}/brands", json=GUDDI, headers=admin)
    url = f"{API}/brands/{created.json()['data']['id']}"
    updated = await client.patch(url, json={"name": "Guddi Co", "logo_url": None}, headers=admin)
    deleted = await client.delete(url, headers=admin)

    assert [r.status_code for r in (created, updated, deleted)] == [201, 200, 200]
    assert updated.json()["data"]["name"] == "Guddi Co"
    assert deleted.json() == {"success": True, "data": None, "error": None, "meta": None}
    assert (await db.execute(select(Brand))).first() is None
    assert await _audit(db) == [
        ("create", "brands", "1", None, {**GUDDI, "logo_url": None, "is_active": True}),
        (
            *("update", "brands", "1"),
            {"name": "Guddi", "logo_url": "None"},
            {"name": "Guddi Co", "logo_url": None},
        ),
        ("delete", "brands", "1", None, None),
    ]


async def test_html_is_cleaned_when_it_is_created_and_changed(
    client: AsyncClient, admin: dict[str, str]
) -> None:
    unsafe = "<p>Hi</p><script>alert(1)</script>"
    page = {"slug": "privacy", "title_en": "<b>Privacy</b>", "content_en": unsafe}

    created = (await client.post(f"{API}/pages", json=page, headers=admin)).json()["data"]
    updated = await client.patch(f"{API}/pages/{created['id']}", json={"content_bn": unsafe}, headers=admin)

    assert (created["content_en"], created["title_en"]) == ("<p>Hi</p>", "<b>Privacy</b>")
    assert updated.json()["data"]["content_bn"] == "<p>Hi</p>"


async def test_conflicts_are_explained_and_change_nothing(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str]
) -> None:
    guddi, trylo = await _add_brands(db, "Guddi", "Trylo")
    category = Category(slug="c", name_en="C")
    db.add(category)
    await db.flush()
    db.add(Product(slug="p", name_en="P", primary_category_id=category.id, brand_id=guddi.id))
    await db.commit()

    answers = [
        await client.post(f"{API}/brands", json=GUDDI, headers=admin),
        await client.patch(f"{API}/brands/{trylo.id}", json={"slug": "guddi"}, headers=admin),
        await client.delete(f"{API}/brands/{guddi.id}", headers=admin),
    ]

    assert [(a.status_code, a.json()["error"]["code"]) for a in answers] == [(409, "CONFLICT")] * 3
    assert [a.json()["error"]["message"] for a in answers] == [
        "admin-brands already exists or references missing data",
        "admin-brands conflicts with existing data",
        "admin-brands is in use and cannot be deleted",
    ]
    db.expire_all()
    slugs = (await db.execute(select(Brand.slug).order_by(Brand.id))).scalars().all()
    assert (slugs, await _audit(db)) == (["guddi", "trylo"], [])


async def test_reading_and_writing_need_their_own_permission(client: AsyncClient, db: AsyncSession) -> None:
    [brand] = await _add_brands(db, "Guddi")
    reader = headers_for(await make_named_staff(db, "reader", ["products.read"]))
    writer = headers_for(await make_named_staff(db, "writer", ["catalog.write"]))
    one = f"{API}/brands/{brand.id}"

    async def status(method: str, url: str, headers: dict[str, str], body: Any = None) -> int:
        return (await client.request(method, url, headers=headers, json=body)).status_code

    writes = (("POST", f"{API}/brands", GUDDI), ("PATCH", one, {"name": "X"}), ("DELETE", one, None))
    assert [await status("GET", url, reader) for url in (f"{API}/brands", one)] == [200, 200]
    assert [await status("GET", url, writer) for url in (f"{API}/brands", one)] == [403, 403]
    assert [await status(method, url, reader, body) for method, url, body in writes] == [403] * 3
    assert [await status(method, url, {}, body) for method, url, body in writes] == [401] * 3


async def test_input_is_checked_against_the_schema_of_the_resource(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str]
) -> None:
    [brand] = await _add_brands(db, "Guddi")

    created = await client.post(f"{API}/brands", json={"slug": "Not A Slug"}, headers=admin)
    updated = await client.patch(f"{API}/brands/{brand.id}", json={"is_active": "maybe"}, headers=admin)

    assert (created.status_code, updated.status_code) == (422, 422)
    assert [e["field"] for e in created.json()["error"]["details"]] == ["slug", "name"]
    assert [e["field"] for e in updated.json()["error"]["details"]] == ["is_active"]


# ---------- on_change ----------
@pytest.fixture
async def watched() -> AsyncIterator[tuple[AsyncClient, list[list[str]]]]:
    """A one-resource app, and the brand names other sessions could see each time on_change was called."""
    seen: list[list[str]] = []

    async def note() -> None:
        async with SessionFactory() as other:
            seen.append(list((await other.execute(select(Brand.name).order_by(Brand.id))).scalars()))

    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(
        crud_router(
            model=Brand,
            create_schema=BrandIn,
            update_schema=BrandUpdate,
            out_schema=BrandOut,
            prefix="/brands",
            tag="Brand",
            read_perm="products.read",
            write_perm="catalog.write",
            on_change=note,
        )
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client, seen


async def test_on_change_runs_after_each_committed_change(
    watched: tuple[AsyncClient, list[list[str]]], admin: dict[str, str]
) -> None:
    client, seen = watched

    await client.post("/brands", json=GUDDI, headers=admin)
    await client.patch("/brands/1", json={"name": "Renamed"}, headers=admin)
    await client.delete("/brands/1", headers=admin)

    assert seen == [["Guddi"], ["Renamed"], []]


async def test_on_change_is_not_called_when_nothing_changed(
    watched: tuple[AsyncClient, list[list[str]]], db: AsyncSession, admin: dict[str, str]
) -> None:
    client, seen = watched
    await _add_brands(db, "Guddi")

    await client.get("/brands", headers=admin)
    await client.get("/brands/1", headers=admin)
    await client.post("/brands", json=GUDDI, headers=admin)
    await client.patch("/brands/999", json={"name": "X"}, headers=admin)
    await client.delete("/brands/999", headers=admin)

    assert seen == []
