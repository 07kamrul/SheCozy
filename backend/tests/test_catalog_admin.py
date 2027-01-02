"""Admin catalog endpoints: products, variants, media, categories, attribute values."""

import io
from decimal import Decimal
from pathlib import Path

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Attribute, AttributeValue, Category, Product, ProductVariant
from tests.factories import headers_for, make_catalog, make_staff
from tests.factories_extra import make_named_staff

API = "/api/v1/admin"
PRODUCT_PERMS = ["products.read", "products.write"]
ALL_PERMS = [*PRODUCT_PERMS, "catalog.write"]


async def _admin(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, ALL_PERMS))


async def _reader(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_named_staff(db, "reader", ["products.read"]))


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (10, 10)).save(buf, "PNG")
    return buf.getvalue()


async def _product(
    db: AsyncSession, slug: str, status: str = "draft", cat: Category | None = None
) -> Product:
    if cat is None:
        cat = Category(slug=f"cat-{slug}", name_en=f"Cat {slug}")
        db.add(cat)
        await db.flush()
    product = Product(slug=slug, name_en=slug.title(), primary_category_id=cat.id, status=status,
                      categories=[cat])
    db.add(product)
    await db.commit()
    return product


# ---------- products: list / get ----------

async def test_list_products_filters_by_query_status_category(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    await _product(db, "lace-panty", status="draft")
    headers = await _admin(db)
    all_rows = (await client.get(f"{API}/products", headers=headers)).json()
    assert all_rows["meta"]["total"] == 2
    row = next(r for r in all_rows["data"] if r["slug"] == "soft-push-up-bra")
    assert row["variant_count"] == 2 and row["total_stock"] == 10
    assert Decimal(row["price_min"]) == Decimal("650") and row["category"] == "Push Up Bra"
    by_sku = (await client.get(f"{API}/products", params={"q": "PU-34"}, headers=headers)).json()
    assert [r["slug"] for r in by_sku["data"]] == ["soft-push-up-bra"]
    drafts = (await client.get(f"{API}/products", params={"status": "draft"}, headers=headers)).json()
    assert [r["slug"] for r in drafts["data"]] == ["lace-panty"]
    assert drafts["data"][0]["price_min"] is None and drafts["data"][0]["image_url"] is None
    in_cat = (await client.get(f"{API}/products", params={"category_id": cat["category"].id},
                               headers=headers)).json()
    assert in_cat["meta"]["total"] == 1


async def test_list_products_hides_archived(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    headers = await _admin(db)
    pid = (await db.execute(select(Product.id))).scalar_one()
    assert (await client.delete(f"{API}/products/{pid}", headers=headers)).status_code == 200
    res = (await client.get(f"{API}/products", headers=headers)).json()
    assert res["meta"]["total"] == 0


async def test_get_product_returns_detail_and_404(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db, stock=3)
    headers = await _admin(db)
    res = await client.get(f"{API}/products/{cat['product'].id}", headers=headers)
    data = res.json()["data"]
    assert res.status_code == 200 and data["slug"] == "soft-push-up-bra"
    assert data["total_stock"] == 3 and len(data["variants"]) == 2
    missing = await client.get(f"{API}/products/999999", headers=headers)
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "NOT_FOUND"


async def test_product_endpoints_require_permissions(client: AsyncClient, db: AsyncSession) -> None:
    reader = await _reader(db)
    assert (await client.get(f"{API}/products", headers=reader)).status_code == 200
    body = {"name_en": "Nope", "primary_category_id": 1}
    assert (await client.post(f"{API}/products", json=body, headers=reader)).status_code == 403
    assert (await client.delete(f"{API}/products/1", headers=reader)).status_code == 403
    assert (await client.post(f"{API}/categories", json={"name_en": "Xx"}, headers=reader)).status_code == 403
    assert (await client.get(f"{API}/products")).status_code == 401


# ---------- products: create ----------

async def test_create_product_dedupes_slug_and_normalises(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    headers = await _admin(db)
    cat_id = (await db.execute(select(Category.id))).scalar_one()
    body = {"name_en": "Soft Push Up Bra", "primary_category_id": cat_id, "tags": [" New ", "", "SALE"],
            "description_html": "<p>Hi</p><script>alert(1)</script>"}
    first = (await client.post(f"{API}/products", json=body, headers=headers)).json()["data"]
    second = (await client.post(f"{API}/products", json=body, headers=headers)).json()["data"]
    assert first["slug"] == "soft-push-up-bra-2" and second["slug"] == "soft-push-up-bra-3"
    assert first["tags"] == ["new", "sale"] and "script" not in first["description_html"]
    assert first["status"] == "draft" and first["published_at"] is None


async def test_a_product_keeps_its_description_in_bangla(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    headers = await _admin(db)
    cat_id = (await db.execute(select(Category.id))).scalar_one()
    body = {"name_en": "Soft Bra", "primary_category_id": cat_id, "status": "draft",
            "short_description": "Soft.", "short_description_bn": "নরম।",
            "description_html": "<p>Soft</p>", "description_html_bn": "<p>নরম</p><script>x</script>"}
    created = (await client.post("/api/v1/admin/products", headers=headers, json=body)).json()["data"]
    assert (created["short_description_bn"], created["description_html_bn"]) == ("নরম।", "<p>নরম</p>")

    url = f"/api/v1/admin/products/{created['id']}"
    change = {"description_html_bn": "<p>আরাম</p><script>x</script>"}
    changed = (await client.patch(url, headers=headers, json=change)).json()["data"]
    assert changed["description_html_bn"] == "<p>আরাম</p>"

    product = await db.get_one(Product, created["id"], populate_existing=True)
    product.status = "active"
    await db.commit()
    shown = (await client.get(f"/api/v1/products/{created['slug']}")).json()["data"]
    assert (shown["short_description_bn"], shown["description_html_bn"]) == ("নরম।", "<p>আরাম</p>")


async def test_create_product_rejects_unknown_category(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    res = await client.post(f"{API}/products", json={"name_en": "Ghost", "primary_category_id": 424242},
                            headers=headers)
    assert res.status_code == 400 and res.json()["error"]["code"] == "INVALID_CATEGORY"
    assert (await db.execute(select(Product))).first() is None


async def test_create_product_validation_errors(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    bad_slug = {"name_en": "Okay", "slug": "Bad Slug!", "primary_category_id": 1}
    assert (await client.post(f"{API}/products", json=bad_slug, headers=headers)).status_code == 422
    short = {"name_en": "x", "primary_category_id": 1}
    res = await client.post(f"{API}/products", json=short, headers=headers)
    assert res.status_code == 422 and res.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_create_product_duplicate_sku_conflicts(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    headers = await _admin(db)
    cat_id = (await db.execute(select(Category.id))).scalar_one()
    body = {"name_en": "Clash", "primary_category_id": cat_id,
            "variants": [{"sku": "SC-PU-34-BLK", "price": "100"}]}
    res = await client.post(f"{API}/products", json=body, headers=headers)
    assert res.status_code == 409 and res.json()["error"]["code"] == "DUPLICATE_SKU"
    assert (await db.execute(select(Product).where(Product.slug == "clash"))).first() is None


# ---------- products: update / archive / bulk ----------

async def test_update_product_fields_categories_images(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    other = await _product(db, "taken-slug")
    extra = Category(slug="sale", name_en="Sale")
    db.add(extra)
    await db.commit()
    headers = await _admin(db)
    pid = cat["product"].id
    body = {"name_en": "Renamed", "slug": "taken-slug", "category_ids": [extra.id],
            "images": [{"url": "http://img/a.webp", "alt": "A"}, {"url": "http://img/b.webp"}],
            "description_html": "<b>x</b><script>y</script>", "tags": ["  Hot ", " "]}
    res = await client.patch(f"{API}/products/{pid}", json=body, headers=headers)
    data = res.json()["data"]
    assert res.status_code == 200, res.text
    assert data["name_en"] == "Renamed" and data["slug"] == "taken-slug-2"
    assert set(data["category_ids"]) == {cat["category"].id, extra.id}
    assert [i["url"] for i in data["images"]] == ["http://img/a.webp", "http://img/b.webp"]
    assert data["tags"] == ["hot"] and "script" not in data["description_html"]
    assert other.id != pid


async def _product_with_extra_category(client: AsyncClient, db: AsyncSession) -> tuple[int, int, dict]:
    cat = await make_catalog(db)
    extra = Category(slug="sale", name_en="Sale")
    db.add(extra)
    await db.commit()
    headers = await _admin(db)
    pid = cat["product"].id
    await client.patch(f"{API}/products/{pid}", json={"category_ids": [extra.id]}, headers=headers)
    return pid, cat["category"].id, headers


async def test_update_product_empty_category_list_keeps_only_primary(
    client: AsyncClient, db: AsyncSession,
) -> None:
    pid, primary_id, headers = await _product_with_extra_category(client, db)
    res = await client.patch(f"{API}/products/{pid}", json={"category_ids": []}, headers=headers)
    assert res.status_code == 200, res.text
    assert res.json()["data"]["category_ids"] == [primary_id]


async def test_update_product_null_or_missing_category_ids_keeps_existing(
    client: AsyncClient, db: AsyncSession,
) -> None:
    pid, primary_id, headers = await _product_with_extra_category(client, db)
    for body in ({"category_ids": None}, {"name_en": "Renamed"}):
        res = await client.patch(f"{API}/products/{pid}", json=body, headers=headers)
        assert len(res.json()["data"]["category_ids"]) == 2
        assert primary_id in res.json()["data"]["category_ids"]


async def test_update_product_publishes_draft_and_404(client: AsyncClient, db: AsyncSession) -> None:
    product = await _product(db, "draft-bra")
    headers = await _admin(db)
    res = await client.patch(f"{API}/products/{product.id}", json={"status": "active"}, headers=headers)
    assert res.json()["data"]["status"] == "active" and res.json()["data"]["published_at"] is not None
    missing = await client.patch(f"{API}/products/999999", json={"name_en": "Nope"}, headers=headers)
    assert missing.status_code == 404


async def test_update_product_rejects_unknown_primary_category(client: AsyncClient, db: AsyncSession) -> None:
    product = await _product(db, "keep-cat")
    headers = await _admin(db)
    res = await client.patch(f"{API}/products/{product.id}", json={"primary_category_id": 777777},
                             headers=headers)
    assert res.status_code == 400 and res.json()["error"]["code"] == "INVALID_CATEGORY"


async def test_archive_product_soft_deletes(client: AsyncClient, db: AsyncSession) -> None:
    product = await _product(db, "old-bra", status="active")
    headers = await _admin(db)
    pid = product.id
    res = await client.delete(f"{API}/products/{pid}", headers=headers)
    assert res.status_code == 200 and res.json()["success"] is True
    db.expire_all()
    stored = await db.get(Product, pid)
    assert stored.status == "archived" and stored.deleted_at is not None
    assert (await client.delete(f"{API}/products/999999", headers=headers)).status_code == 404


async def test_bulk_status_updates_existing_products(client: AsyncClient, db: AsyncSession) -> None:
    a = await _product(db, "bulk-a")
    b = await _product(db, "bulk-b")
    headers = await _admin(db)
    body = {"product_ids": [a.id, b.id, 999999], "status": "active"}
    res = await client.post(f"{API}/products/bulk-status", json=body, headers=headers)
    assert res.json()["data"] == {"updated": 2, "unknown_ids": [999999]}
    db.expire_all()
    rows = (await db.execute(select(Product))).scalars().all()
    assert {p.status for p in rows} == {"active"} and all(p.published_at for p in rows)
    empty = await client.post(f"{API}/products/bulk-status", json={"product_ids": [], "status": "active"},
                              headers=headers)
    assert empty.status_code == 422


# ---------- variants ----------

async def test_bulk_status_all_unknown_ids_reports_all(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    res = await client.post(f"{API}/products/bulk-status",
                            json={"product_ids": [888888, 999999], "status": "active"}, headers=headers)
    assert res.json()["data"] == {"updated": 0, "unknown_ids": [888888, 999999]}


async def test_add_variant_auto_sku_and_opening_stock(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    headers = await _admin(db)
    pid = cat["product"].id
    s36 = (await db.execute(select(AttributeValue).where(AttributeValue.value == "36"))).scalar_one()
    res = await client.post(f"{API}/products/{pid}/variants", headers=headers,
                            json={"price": "700", "value_ids": [s36.id], "opening_stock": 4})
    assert res.status_code == 201, res.text
    new = next(v for v in res.json()["data"]["variants"] if v["sku"] == f"SC-{pid}-36")
    assert new["available"] == 4 and Decimal(new["price"]) == Decimal("700")
    plain = await client.post(f"{API}/products/{pid}/variants", headers=headers, json={"price": "10"})
    assert any(v["sku"] == f"SC-{pid}" for v in plain.json()["data"]["variants"])


async def test_add_variant_errors(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    headers = await _admin(db)
    pid = cat["product"].id
    values = (await db.execute(select(AttributeValue).order_by(AttributeValue.id))).scalars().all()
    s34, s36 = values[0], values[1]
    url = f"{API}/products/{pid}/variants"
    dup = await client.post(url, headers=headers, json={"price": "1", "sku": "SC-PU-34-BLK"})
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "DUPLICATE_SKU"
    unknown = await client.post(url, headers=headers, json={"price": "1", "value_ids": [999999]})
    assert unknown.json()["error"]["code"] == "INVALID_ATTRIBUTE_VALUE"
    same_attr = await client.post(url, headers=headers, json={"price": "1", "value_ids": [s34.id, s36.id]})
    assert same_attr.json()["error"]["code"] == "DUPLICATE_ATTRIBUTE"
    assert (await client.post(url, headers=headers, json={"price": "0"})).status_code == 422
    missing = await client.post(f"{API}/products/999999/variants", headers=headers, json={"price": "1"})
    assert missing.status_code == 404
    count = len((await db.execute(select(ProductVariant))).scalars().all())
    assert count == 2


async def test_generate_variants_skips_existing_combos(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    headers = await _admin(db)
    pid = cat["product"].id
    by_value = {v.value: v.id for v in (await db.execute(select(AttributeValue))).scalars()}
    body = {"value_ids_by_attribute": {"size": [by_value["34"], by_value["36"]],
                                       "color": [by_value["black"]]},
            "price": "500", "opening_stock": 2}
    res = await client.post(f"{API}/products/{pid}/variants/generate", json=body, headers=headers)
    assert res.status_code == 200 and len(res.json()["data"]["variants"]) == 2
    body["value_ids_by_attribute"] = {"size": [by_value["34"]]}
    res = await client.post(f"{API}/products/{pid}/variants/generate", json=body, headers=headers)
    variants = res.json()["data"]["variants"]
    assert len(variants) == 3 and any(v["sku"] == f"SC-{pid}-34" and v["available"] == 2 for v in variants)


async def test_generate_variants_requires_values(client: AsyncClient, db: AsyncSession) -> None:
    product = await _product(db, "gen-empty")
    headers = await _admin(db)
    body = {"value_ids_by_attribute": {"size": []}, "price": "5"}
    res = await client.post(f"{API}/products/{product.id}/variants/generate", json=body, headers=headers)
    assert res.status_code == 400 and res.json()["error"]["code"] == "NO_VALUES"


async def test_update_variant_changes_fields(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db, stock=6)
    headers = await _admin(db)
    vid = cat["variant"].id
    res = await client.patch(f"{API}/variants/{vid}", headers=headers,
                             json={"price": "799.50", "is_active": False, "barcode": "123"})
    data = res.json()["data"]
    assert res.status_code == 200 and Decimal(data["price"]) == Decimal("799.50")
    assert data["is_active"] is False and data["barcode"] == "123" and data["available"] == 6
    db.expire_all()
    assert (await db.get(ProductVariant, vid)).price == Decimal("799.50")


async def test_update_variant_duplicate_sku_and_404(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    headers = await _admin(db)
    res = await client.patch(f"{API}/variants/{cat['variant'].id}", headers=headers,
                             json={"sku": "SC-PU-36-BLK"})
    assert res.status_code == 409 and res.json()["error"]["code"] == "DUPLICATE_SKU"
    assert (await client.patch(f"{API}/variants/999999", headers=headers, json={})).status_code == 404


# ---------- media ----------

async def test_upload_media_stores_webp(client: AsyncClient, db: AsyncSession) -> None:
    from sqlalchemy import select

    from app.core.config import get_settings
    from app.modules.content.models import MediaAsset

    headers = await _admin(db)
    res = await client.post(f"{API}/media", params={"folder": "products"}, headers=headers,
                            files={"file": ("a.png", _png(), "image/png")})
    assert res.status_code == 201, res.text
    url = res.json()["data"]["url"]
    assert "/products/" in url and url.endswith(".webp")
    stored = Path(get_settings().media_root) / "products" / url.rsplit("/", 1)[1]
    assert stored.exists()
    asset = (await db.execute(select(MediaAsset).where(MediaAsset.url == url))).scalar_one_or_none()
    assert asset is not None
    assert asset.folder == "products"
    assert asset.source == "upload"
    assert asset.size_bytes == stored.stat().st_size


async def test_upload_media_requires_file_and_permission(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    assert (await client.post(f"{API}/media", headers=headers)).status_code == 422
    reader = await _reader(db)
    res = await client.post(f"{API}/media", headers=reader, files={"file": ("a.png", _png(), "image/png")})
    assert res.status_code == 403


# ---------- categories ----------

async def test_category_crud_flow(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    created = await client.post(f"{API}/categories", json={"name_en": "Night Wear", "sort_order": 2},
                                headers=headers)
    assert created.status_code == 201, created.text
    cid = created.json()["data"]["id"]
    assert created.json()["data"]["slug"] == "night-wear"
    await client.post(f"{API}/categories", json={"name_en": "Bras", "slug": "bras-x"}, headers=headers)
    listed = (await client.get(f"{API}/categories", headers=headers)).json()["data"]
    assert [c["slug"] for c in listed] == ["bras-x", "night-wear"]
    patched = await client.patch(f"{API}/categories/{cid}", json={"name_en": "Sleep"}, headers=headers)
    assert patched.json()["data"]["name_en"] == "Sleep" and patched.json()["data"]["slug"] == "night-wear"
    assert (await client.delete(f"{API}/categories/{cid}", headers=headers)).status_code == 200
    db.expire_all()
    assert (await db.get(Category, cid)).is_active is False


async def test_category_errors(client: AsyncClient, db: AsyncSession) -> None:
    headers = await _admin(db)
    assert (await client.post(f"{API}/categories", json={"name_en": "x"}, headers=headers)).status_code == 422
    assert (await client.patch(f"{API}/categories/999999", json={}, headers=headers)).status_code == 404
    assert (await client.delete(f"{API}/categories/999999", headers=headers)).status_code == 404


# ---------- attributes ----------

async def test_attributes_list_and_add_value(client: AsyncClient, db: AsyncSession) -> None:
    size = Attribute(code="size", name_en="Size", sort_order=1)
    color = Attribute(code="color", name_en="Color", sort_order=0)
    db.add_all([size, color])
    await db.commit()
    headers = await _admin(db)
    listed = (await client.get(f"{API}/attributes", headers=headers)).json()["data"]
    assert [a["code"] for a in listed] == ["color", "size"]
    body = {"value": "red", "label_en": "Red", "color_hex": "#FF0000"}
    res = await client.post(f"{API}/attributes/{color.id}/values", json=body, headers=headers)
    assert res.status_code == 201 and res.json()["data"]["color_hex"] == "#FF0000"
    stored = (await db.execute(select(AttributeValue))).scalar_one()
    assert stored.attribute_id == color.id and stored.value == "red"
    bad_hex = {**body, "color_hex": "red"}
    assert (await client.post(f"{API}/attributes/{color.id}/values", json=bad_hex,
                              headers=headers)).status_code == 422
    missing = await client.post(f"{API}/attributes/999999/values", json=body, headers=headers)
    assert missing.status_code == 404


@pytest.mark.parametrize(("typed", "saved"), [
    ({"label_en": "Sky Blue"}, "আকাশি"),
    ({"label_en": "Sky Blue", "label_bn": "নীলাভ"}, "নীলাভ"),
    ({"label_en": "Tiger Print"}, None),
])
async def test_a_known_colour_gets_its_bangla_name_unless_staff_type_one(
    client: AsyncClient, db: AsyncSession, typed: dict[str, str], saved: str | None
) -> None:
    color = Attribute(code="color", name_en="Color")
    db.add(color)
    await db.commit()

    res = await client.post(
        f"{API}/attributes/{color.id}/values", json={"value": "new", **typed}, headers=await _admin(db)
    )

    assert res.status_code == 201 and res.json()["data"]["label_bn"] == saved


# ---------- catalog sync ----------

async def test_catalog_sync_status_and_trigger(
    client: AsyncClient, db: AsyncSession, monkeypatch
) -> None:
    import app.modules.catalog.admin_router as admin_router_mod
    from app.modules.content.models import CatalogSyncRun

    await make_catalog(db)
    headers = await _admin(db)
    reader = await _reader(db)

    db.add(
        CatalogSyncRun(
            state="succeeded",
            stage="done",
            source="startup",
            exit_code=0,
            message="Catalog sync completed successfully",
        )
    )
    await db.commit()

    assert (await client.get(f"{API}/catalog-sync/status", headers=reader)).status_code == 403
    res = await client.get(f"{API}/catalog-sync/status", headers=headers)
    assert res.status_code == 200
    body = res.json()["data"]
    assert body["sync"]["state"] == "succeeded"
    assert body["sync"]["stage"] == "done"
    assert body["sync"]["source"] == "startup"
    assert body["counts"]["products"] == 1
    assert body["counts"]["categories"] == 1
    assert "media_assets" in body["counts"]

    spawned: list[tuple[list[str], dict]] = []

    class _FakeProc:
        pid = 43210

    async def fake_exec(*cmd, env=None):
        spawned.append((list(cmd), env or {}))
        return _FakeProc()

    monkeypatch.setattr(admin_router_mod.asyncio, "create_subprocess_exec", fake_exec)
    trig = await client.post(
        f"{API}/catalog-sync/trigger", params={"update_existing": "true"}, headers=headers
    )
    assert trig.status_code == 202
    assert trig.json()["data"] == {"started": True, "pid": 43210, "update_existing": True}
    assert len(spawned) == 1
    assert spawned[0][1]["SC_CATALOG_SYNC_UPDATE_EXISTING"] == "true"
    assert spawned[0][1]["SC_CATALOG_SYNC_SOURCE"] == "manual"
