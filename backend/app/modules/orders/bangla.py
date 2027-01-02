"""The Bangla words for what an order names: its products, their options and the area of the address.

An order keeps its English words from the day it was placed. The Bangla ones are looked up when it is read
and left out once the English ones have changed: the new name of a product is not what was bought.
"""

from collections.abc import Collection
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, load_only, raiseload

from app.modules.catalog.models import Product, ProductVariant
from app.modules.orders.models import Order, OrderItem
from app.modules.orders.schemas import OrderItemOut, OrderOut
from app.modules.shipping.fees import resolve_area


@dataclass(frozen=True)
class BanglaNames:
    product: str | None
    option: str | None


async def item_names(db: AsyncSession, items: Collection[OrderItem]) -> dict[int, BanglaNames]:
    """The Bangla names of ordered items, by the id of the item."""
    stmt = (
        select(ProductVariant)
        .where(ProductVariant.id.in_({item.variant_id for item in items}))
        .options(
            joinedload(ProductVariant.product).options(
                load_only(Product.name_en, Product.name_bn), raiseload("*")
            )
        )
    )
    variants = {variant.id: variant for variant in (await db.execute(stmt)).scalars()}
    return {item.id: _names(item, variants[item.variant_id]) for item in items}


def _names(item: OrderItem, variant: ProductVariant) -> BanglaNames:
    return BanglaNames(
        product=variant.product.name_bn if variant.product.name_en == item.product_name else None,
        option=variant.label_bn if variant.label == item.variant_label else None,
    )


async def items_for_customer(db: AsyncSession, order: Order) -> list[OrderItemOut]:
    names = await item_names(db, order.items)
    return [
        OrderItemOut.model_validate(item).model_copy(
            update={"product_name_bn": names[item.id].product, "variant_label_bn": names[item.id].option}
        )
        for item in order.items
    ]


async def address_in_bangla(db: AsyncSession, order: Order) -> str | None:
    """The address with the Bangla names of its area. What the customer typed stays as it is."""
    area = await resolve_area(db, order.area_id)
    if not order.address_text.endswith(area.address_suffix):
        return None
    return order.address_text.removesuffix(area.address_suffix) + area.address_suffix_bn


async def order_for_customer(db: AsyncSession, order: Order) -> OrderOut:
    return OrderOut.model_validate(order).model_copy(
        update={
            "items": await items_for_customer(db, order),
            "address_text_bn": await address_in_bangla(db, order),
        }
    )
