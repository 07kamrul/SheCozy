"""Extra test builders for peripheral modules (content, reviews, staff, reports, search)."""

import itertools
from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.modules.catalog.models import ProductVariant
from app.modules.orders.models import Order, OrderItem
from app.modules.users.models import Permission, Role, User

_order_seq = itertools.count(500000)


async def make_named_staff(db: AsyncSession, role_name: str, permissions: list[str]) -> User:
    """Staff user with a uniquely named role (tests.factories.make_staff names roles by permission count)."""
    existing = {
        p.code: p
        for p in (await db.execute(select(Permission).where(Permission.code.in_(permissions)))).scalars()
    }
    role = Role(name=role_name, permissions=[existing.get(c) or Permission(code=c) for c in permissions])
    user = User(
        kind="staff",
        full_name=f"Staff {role_name}",
        email=f"{role_name}@shecozy.test",
        password_hash=hash_password("staff-pass-123"),
        roles=[role],
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def make_order(
    db: AsyncSession,
    *,
    locations: dict[str, int],
    variant: ProductVariant,
    status: str = "delivered",
    phone: str = "+8801711111111",
    user_id: int | None = None,
    qty: int = 1,
    unit_price: Decimal = Decimal("650"),
    shipping_fee: Decimal = Decimal("70"),
    discount: Decimal = Decimal("0"),
    payment_method: str = "cod",
    payment_status: str = "unpaid",
    created_at: datetime | None = None,
    **extra: object,
) -> Order:
    """Insert an order with one line item directly (bypasses checkout)."""
    subtotal = unit_price * qty
    order = Order(
        code=f"SC{next(_order_seq)}",
        user_id=user_id,
        customer_name="Customer",
        phone=phone,
        area_id=locations["inside_area"],
        shipping_zone_id=locations["inside_zone"],
        address_line="House 1",
        address_text="House 1, Mirpur",
        status=status,
        payment_status=payment_status,
        payment_method=payment_method,
        subtotal=subtotal,
        discount_total=discount,
        shipping_fee=shipping_fee,
        grand_total=subtotal - discount + shipping_fee,
        **extra,
    )
    if created_at is not None:
        order.created_at = created_at
    order.items = [
        OrderItem(
            variant_id=variant.id,
            product_id=variant.product_id,
            product_name="Soft Push Up Bra",
            product_slug="soft-push-up-bra",
            variant_label="34 / Black",
            sku=variant.sku,
            unit_price=unit_price,
            unit_cost=variant.cost_price,
            qty=qty,
            line_total=subtotal,
        )
    ]
    db.add(order)
    await db.commit()
    await db.refresh(order)
    return order
