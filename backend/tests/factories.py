"""Reusable test data builders."""

from decimal import Decimal

from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password
from app.modules.catalog.models import Attribute, AttributeValue, Category, Product, ProductVariant
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.modules.locations.models import Area, District, Division, ShippingZone
from app.modules.users.models import Permission, Role, User


async def make_staff(
    db: AsyncSession, permissions: list[str] | None = None, super_admin: bool = False
) -> User:
    role = Role(name="super_admin" if super_admin else f"role_{len(permissions or [])}")
    role.permissions = [Permission(code=c) for c in (permissions or [])]
    user = User(kind="staff", full_name="Staff", email=f"staff{id(role)}@shecozy.test",
                password_hash=hash_password("staff-pass-123"), roles=[role])
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


def headers_for(user: User) -> dict[str, str]:
    perms = user.permission_codes if user.kind == "staff" else None
    token = create_access_token(user.id, user.kind, perms, is_phone_verified=user.is_phone_verified)
    return {"Authorization": f"Bearer {token}"}


async def make_customer(db: AsyncSession, phone: str = "+8801711111111") -> User:
    user = User(kind="customer", full_name="Customer", phone=phone, is_phone_verified=True)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def register(client: AsyncClient, body: dict[str, str]) -> Response:
    """Request the SMS code for body["phone"] and register with it."""
    otp = await client.post("/api/v1/auth/otp/request", json={"phone": body["phone"], "purpose": "register"})
    return await client.post("/api/v1/auth/register", json={**body, "code": otp.json()["data"]["debug_code"]})


async def make_locations(db: AsyncSession) -> dict[str, int]:
    inside = ShippingZone(code="inside_dhaka", name="Inside Dhaka", base_fee=Decimal("70"),
                          free_shipping_threshold=Decimal("3000"), est_days_min=1, est_days_max=2)
    outside = ShippingZone(code="outside_dhaka", name="Outside Dhaka", base_fee=Decimal("130"),
                           est_days_min=2, est_days_max=4)
    division = Division(name_en="Dhaka", name_bn="ঢাকা")
    db.add_all([inside, outside, division])
    await db.flush()
    district = District(division_id=division.id, name_en="Dhaka", name_bn="ঢাকা")
    db.add(district)
    await db.flush()
    mirpur = Area(district_id=district.id, name_en="Mirpur", name_bn="মিরপুর", shipping_zone_id=inside.id)
    savar = Area(district_id=district.id, name_en="Far Area", name_bn="দূর", shipping_zone_id=outside.id)
    db.add_all([mirpur, savar])
    await db.commit()
    return {"inside_area": mirpur.id, "outside_area": savar.id, "inside_zone": inside.id}


async def make_catalog(db: AsyncSession, stock: int = 10, price: str = "650") -> dict[str, object]:
    """One active product with 2 variants (34/Black, 36/Black) and stock in the default warehouse."""
    wh = Warehouse(code="MAIN", name="Main", is_default=True)
    size = Attribute(code="size", name_en="Size", sort_order=0)
    color = Attribute(code="color", name_en="Color", display="swatch", sort_order=1)
    db.add_all([wh, size, color])
    await db.flush()
    s34 = AttributeValue(attribute_id=size.id, value="34", label_en="34", sort_order=1)
    s36 = AttributeValue(attribute_id=size.id, value="36", label_en="36", sort_order=2)
    black = AttributeValue(attribute_id=color.id, value="black", label_en="Black", color_hex="#000000")
    cat = Category(slug="push-up-bra", name_en="Push Up Bra")
    db.add_all([s34, s36, black, cat])
    await db.flush()
    product = Product(slug="soft-push-up-bra", name_en="Soft Push Up Bra", primary_category_id=cat.id,
                      status="active", categories=[cat], tags=["new-arrival"])
    v1 = ProductVariant(
        sku="SC-PU-34-BLK", price=Decimal(price), cost_price=Decimal("300"), values=[s34, black]
    )
    v2 = ProductVariant(
        sku="SC-PU-36-BLK", price=Decimal(price), cost_price=Decimal("300"), values=[s36, black]
    )
    product.variants = [v1, v2]
    db.add(product)
    await db.flush()
    db.add_all([
        InventoryLevel(variant_id=v1.id, warehouse_id=wh.id, on_hand=stock),
        InventoryLevel(variant_id=v2.id, warehouse_id=wh.id, on_hand=0),
    ])
    await db.commit()
    return {"product": product, "variant": v1, "oos_variant": v2, "category": cat, "warehouse": wh}
