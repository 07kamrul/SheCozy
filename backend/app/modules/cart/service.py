"""Server-side cart: guest token or user-bound, priced live with campaign discounts and coupons."""

from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, overload

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError, Conflict, NotFound
from app.core.text import bangla_digits
from app.modules.cart.models import Cart, CartItem
from app.modules.catalog.models import AttributeValue, ProductVariant
from app.modules.inventory.service import available_map, locked_available
from app.modules.promotions.coupons import CouponResult, PricedLine, evaluate_coupon
from app.modules.promotions.pricing import campaign_discounts, effective_price
from app.modules.users.models import User

MAX_QTY_PER_LINE = 10
ZERO = Decimal("0")


class CartVariantOption(BaseModel):
    id: int
    label: str
    label_bn: str
    size: str | None = None
    size_bn: str | None = None
    color: str | None = None
    color_bn: str | None = None
    price: Decimal
    available: int
    in_stock: bool


class CartLineOut(BaseModel):
    id: int
    variant_id: int
    product_id: int
    product_slug: str
    product_name: str
    product_name_bn: str | None
    variant_label: str
    variant_label_bn: str
    sku: str
    image_url: str | None
    unit_price: Decimal
    compare_at_price: Decimal | None
    qty: int
    line_total: Decimal
    available: int
    warning: str | None
    warning_bn: str | None
    sibling_variants: list[CartVariantOption] = []


class CartOut(BaseModel):
    token: str
    items: list[CartLineOut]
    item_count: int
    subtotal: Decimal
    discount: Decimal
    coupon_code: str | None
    coupon_error: str | None
    coupon_error_bn: str | None
    free_shipping: bool
    total_weight_grams: int


@dataclass(frozen=True)
class PricedCart:
    lines: list[CartLineOut]
    priced: list[PricedLine]
    variants: dict[int, ProductVariant]


@overload
async def get_cart(
    db: AsyncSession, token: str | None, user: User | None, create: Literal[True] = True
) -> Cart: ...


@overload
async def get_cart(
    db: AsyncSession, token: str | None, user: User | None, create: Literal[False]
) -> Cart | None: ...


async def get_cart(
    db: AsyncSession, token: str | None, user: User | None, create: bool = True
) -> Cart | None:
    cart = None
    if user is not None:
        cart = (await db.execute(select(Cart).where(Cart.user_id == user.id))).scalar_one_or_none()
    if cart is None and token:
        cart = (await db.execute(select(Cart).where(Cart.token == token))).scalar_one_or_none()
        if cart is not None and cart.user_id is not None and (user is None or cart.user_id != user.id):
            cart = None  # a user's cart is never reachable by token alone
        elif cart is not None and user is not None:
            cart.user_id = user.id
    if cart is None and create:
        cart = Cart(user_id=user.id if user else None, items=[])
        db.add(cart)
        await db.flush()
    return cart


def variant_photo(variant: ProductVariant) -> str | None:
    """The photo of the chosen colour, or the product's first photo when that colour has none."""
    images = variant.product.images
    chosen = {value.id for value in variant.values}
    in_colour = next((image for image in images if image.color_value_id in chosen), None)
    photo = in_colour or next(iter(images), None)
    return photo.url if photo else None


def _option(variant: ProductVariant, code: str) -> tuple[str | None, str | None]:
    """The size or the colour of a variant, in English and Bangla."""
    for val in variant.values:
        if val.attribute and val.attribute.code == code:
            return val.label_en, val.label_bn
    return None, None


def _warning(is_sellable: bool, available: int, qty: int) -> tuple[str | None, str | None]:
    """Why a line cannot be ordered as it is, in English and Bangla."""
    if not is_sellable:
        return "This item is no longer available", "পণ্যটি এখন আর পাওয়া যাচ্ছে না"
    if available >= qty:
        return None, None
    if available == 0:
        return "Out of stock", "স্টকে নেই"
    return f"Only {available} left", f"স্টকে আর মাত্র {bangla_digits(available)}টি আছে"


async def _sibling_options(
    db: AsyncSession, product_ids: set[int], discounts: dict[int, Decimal]
) -> dict[int, list[CartVariantOption]]:
    if not product_ids:
        return {}
    rows = (
        await db.execute(
            select(ProductVariant)
            .where(ProductVariant.product_id.in_(product_ids), ProductVariant.is_active.is_(True))
            .options(selectinload(ProductVariant.values).selectinload(AttributeValue.attribute))
            .order_by(ProductVariant.id)
        )
    ).scalars().all()
    stock = await available_map(db, [v.id for v in rows])
    by_product: dict[int, list[CartVariantOption]] = {}
    for v in rows:
        avail = stock.get(v.id, 0)
        (size, size_bn), (color, color_bn) = _option(v, "size"), _option(v, "color")
        by_product.setdefault(v.product_id, []).append(
            CartVariantOption(
                id=v.id,
                label=v.label,
                label_bn=v.label_bn,
                size=size,
                size_bn=size_bn,
                color=color,
                color_bn=color_bn,
                price=effective_price(v.price, v.compare_at_price, discounts.get(v.product_id)).price,
                available=avail,
                in_stock=avail > 0,
            )
        )
    return by_product


async def price_lines(db: AsyncSession, items: list[CartItem]) -> PricedCart:
    variants = {i.variant_id: i.variant for i in items}
    stock = await available_map(db, variants.keys())
    product_ids = {v.product_id for v in variants.values()}
    discounts = await campaign_discounts(db, list(product_ids))
    siblings = await _sibling_options(db, product_ids, discounts)
    lines, priced = [], []
    for item in items:
        v = item.variant
        p = v.product
        price = effective_price(v.price, v.compare_at_price, discounts.get(p.id))
        available = stock.get(v.id, 0)
        sellable = v.is_active and p.status == "active" and p.deleted_at is None
        warning, warning_bn = _warning(sellable, available, item.qty)
        line_total = price.price * item.qty
        lines.append(CartLineOut(
            id=item.id or 0, variant_id=v.id, product_id=p.id, product_slug=p.slug, product_name=p.name_en,
            product_name_bn=p.name_bn, variant_label=v.label, variant_label_bn=v.label_bn, sku=v.sku,
            image_url=variant_photo(v),
            unit_price=price.price, compare_at_price=price.compare_at, qty=item.qty, line_total=line_total,
            available=available, warning=warning, warning_bn=warning_bn,
            sibling_variants=siblings.get(p.id, []),
        ))
        priced.append(PricedLine(product_id=p.id, category_ids=tuple(c.id for c in p.categories),
                                 line_total=line_total))
    return PricedCart(lines=lines, priced=priced, variants=variants)


async def view(db: AsyncSession, cart: Cart, phone: str | None = None) -> CartOut:
    priced = await price_lines(db, list(cart.items))
    subtotal = sum((line.line_total for line in priced.lines), ZERO)
    discount, coupon_error, coupon_error_bn, free_shipping = ZERO, None, None, False
    if cart.coupon_code and priced.lines:
        try:
            result: CouponResult = await evaluate_coupon(db, cart.coupon_code, priced.priced, phone)
            discount, free_shipping = result.discount, result.free_shipping
        except AppError as exc:
            coupon_error, coupon_error_bn = exc.message, exc.message_bn
    weight = sum(v.weight_grams * i.qty for i in cart.items for v in [i.variant])
    return CartOut(
        token=cart.token,
        items=priced.lines,
        item_count=sum(i.qty for i in cart.items),
        subtotal=subtotal,
        discount=discount,
        coupon_code=cart.coupon_code,
        coupon_error=coupon_error,
        coupon_error_bn=coupon_error_bn,
        free_shipping=free_shipping,
        total_weight_grams=weight,
    )


async def _sellable_variant(db: AsyncSession, variant_id: int) -> ProductVariant:
    variant = await db.get(ProductVariant, variant_id)
    if variant is None or not variant.is_active or variant.product.status != "active":
        raise NotFound("This product option is not available")
    return variant


async def add_item(db: AsyncSession, cart: Cart, variant_id: int, qty: int) -> None:
    await _sellable_variant(db, variant_id)
    existing = next((i for i in cart.items if i.variant_id == variant_id), None)
    new_qty = (existing.qty if existing else 0) + qty
    if new_qty > MAX_QTY_PER_LINE:
        raise _too_many()
    available = (await available_map(db, [variant_id])).get(variant_id, 0)
    if available < new_qty:
        raise Conflict("Not enough stock" if available else "This item is out of stock", code="OUT_OF_STOCK",
                       details={"available": available})
    if existing:
        existing.qty = new_qty
    else:
        cart.items.append(CartItem(variant_id=variant_id, qty=qty))
    await db.commit()


def _too_many() -> AppError:
    return AppError(
        f"You can order at most {MAX_QTY_PER_LINE} of one item",
        code="QTY_LIMIT",
        details={"max": MAX_QTY_PER_LINE},
    )


def _check_qty(qty: int, available: int) -> None:
    if qty > MAX_QTY_PER_LINE:
        raise _too_many()
    if qty > available:
        raise Conflict(
            f"Only {available} available" if available else "This option is out of stock",
            code="OUT_OF_STOCK",
            details={"available": available},
        )


async def _swap_variant(db: AsyncSession, cart: Cart, item: CartItem, variant_id: int, qty: int) -> None:
    """Move a line to another option of its product, joining the line that already holds that option."""
    target = await _sellable_variant(db, variant_id)
    if target.product_id != item.variant.product_id:
        raise AppError("Option must belong to the same product", code="INVALID_VARIANT")
    existing = next((i for i in cart.items if i.variant_id == variant_id), None)
    merged_qty = (existing.qty if existing else 0) + qty
    _check_qty(merged_qty, await locked_available(db, variant_id))
    if existing:
        existing.qty = merged_qty
        cart.items.remove(item)
        return
    item.variant_id = variant_id
    item.variant = target
    item.qty = qty


async def update_item(
    db: AsyncSession, cart: Cart, item_id: int, qty: int | None = None, variant_id: int | None = None
) -> None:
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise NotFound("Item not found in cart")
    target_qty = qty if qty is not None else item.qty
    if variant_id is not None and variant_id != item.variant_id:
        await _swap_variant(db, cart, item, variant_id, target_qty)
    else:
        _check_qty(target_qty, await locked_available(db, item.variant_id))
        item.qty = target_qty
    await db.commit()


async def set_qty(db: AsyncSession, cart: Cart, item_id: int, qty: int) -> None:
    await update_item(db, cart, item_id, qty=qty)


async def remove_item(db: AsyncSession, cart: Cart, item_id: int) -> None:
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise NotFound("Item not found in cart")
    cart.items.remove(item)
    await db.commit()


async def apply_coupon(db: AsyncSession, cart: Cart, code: str, phone: str | None) -> None:
    if not cart.items:
        raise AppError("Add items to your cart before applying a coupon", code="CART_EMPTY")
    priced = await price_lines(db, list(cart.items))
    await evaluate_coupon(db, code, priced.priced, phone)  # raises with a clear message if invalid
    cart.coupon_code = code.strip().upper()
    await db.commit()


async def merge_guest_cart(db: AsyncSession, guest_token: str, user: User) -> Cart:
    user_cart = await get_cart(db, None, user)
    guest = (
        await db.execute(select(Cart).where(Cart.token == guest_token, Cart.user_id.is_(None)))
    ).scalar_one_or_none()
    if guest is None or guest.id == user_cart.id:
        return user_cart
    for item in guest.items:
        mine = next((i for i in user_cart.items if i.variant_id == item.variant_id), None)
        if mine:
            mine.qty = min(mine.qty + item.qty, MAX_QTY_PER_LINE)
        else:
            # Pass the loaded variant: view() reads item.variant, and a lazy load there fails under async.
            user_cart.items.append(CartItem(variant_id=item.variant_id, variant=item.variant, qty=item.qty))
    user_cart.coupon_code = user_cart.coupon_code or guest.coupon_code
    await db.delete(guest)
    await db.commit()
    return user_cart


async def clear(db: AsyncSession, cart: Cart) -> None:
    cart.items.clear()
    cart.coupon_code = None
