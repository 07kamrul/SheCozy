"""Cart and wishlist endpoints. Guests identify their cart with the X-Cart-Token header."""

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.deps import CartToken, CurrentUser, DbSession, OptionalUser
from app.core.errors import AppError, NotFound
from app.core.responses import ApiResponse, ok
from app.modules.cart import service
from app.modules.cart.models import WishlistItem
from app.modules.cart.service import CartOut
from app.modules.catalog.models import Product
from app.modules.catalog.queries import to_cards
from app.modules.catalog.schemas import ProductCard

router = APIRouter(tags=["cart"])


class AddItemIn(BaseModel):
    variant_id: int
    qty: int = Field(1, ge=1, le=service.MAX_QTY_PER_LINE)


class QtyIn(BaseModel):
    qty: int | None = Field(None, ge=1, le=service.MAX_QTY_PER_LINE)
    variant_id: int | None = Field(None, ge=1)


class CouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=40)


class MergeIn(BaseModel):
    cart_token: str = Field(min_length=10, max_length=36)


async def _cart_view(db: DbSession, token: str | None, user: OptionalUser) -> dict:
    cart = await service.get_cart(db, token, user)
    await db.commit()
    return ok(await service.view(db, cart, user.phone if user else None))


@router.post("/cart", response_model=ApiResponse[CartOut], status_code=201)
async def create_cart(db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    return await _cart_view(db, token, user)


@router.get("/cart", response_model=ApiResponse[CartOut])
async def get_cart(db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    return await _cart_view(db, token, user)


@router.post("/cart/items", response_model=ApiResponse[CartOut])
async def add_item(body: AddItemIn, db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    cart = await service.get_cart(db, token, user)
    await service.add_item(db, cart, body.variant_id, body.qty)
    return await _cart_view(db, cart.token, user)


@router.patch("/cart/items/{item_id}", response_model=ApiResponse[CartOut])
async def update_item(
    item_id: int, body: QtyIn, db: DbSession, user: OptionalUser, token: CartToken = None
) -> dict:
    if body.qty is None and body.variant_id is None:
        raise AppError("Provide qty or variant_id to update", code="INVALID_UPDATE")
    cart = await service.get_cart(db, token, user)
    await service.update_item(db, cart, item_id, qty=body.qty, variant_id=body.variant_id)
    return await _cart_view(db, cart.token, user)


@router.delete("/cart/items/{item_id}", response_model=ApiResponse[CartOut])
async def remove_item(item_id: int, db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    cart = await service.get_cart(db, token, user)
    await service.remove_item(db, cart, item_id)
    return await _cart_view(db, cart.token, user)


@router.post("/cart/coupon", response_model=ApiResponse[CartOut])
async def apply_coupon(body: CouponIn, db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    cart = await service.get_cart(db, token, user)
    await service.apply_coupon(db, cart, body.code, user.phone if user else None)
    return await _cart_view(db, cart.token, user)


@router.delete("/cart/coupon", response_model=ApiResponse[CartOut])
async def remove_coupon(db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    cart = await service.get_cart(db, token, user)
    cart.coupon_code = None
    await db.commit()
    return await _cart_view(db, cart.token, user)


@router.post("/cart/merge", response_model=ApiResponse[CartOut])
async def merge(body: MergeIn, db: DbSession, user: CurrentUser) -> dict:
    cart = await service.merge_guest_cart(db, body.cart_token, user)
    return ok(await service.view(db, cart, user.phone))


@router.get("/me/wishlist", response_model=ApiResponse[list[ProductCard]])
async def wishlist(db: DbSession, user: CurrentUser) -> dict:
    rows = (await db.execute(
        select(Product).join(WishlistItem, WishlistItem.product_id == Product.id)
        .where(WishlistItem.user_id == user.id, Product.deleted_at.is_(None))
        .order_by(WishlistItem.created_at.desc())
    )).scalars().all()
    return ok(await to_cards(db, list(rows)))


@router.post("/me/wishlist/{product_id}", response_model=ApiResponse[None], status_code=201)
async def add_wishlist(product_id: int, db: DbSession, user: CurrentUser) -> dict:
    if await db.get(Product, product_id) is None:
        raise NotFound("Product not found")
    if await db.get(WishlistItem, {"user_id": user.id, "product_id": product_id}) is None:
        count = len(
            (await db.execute(select(WishlistItem.product_id).where(WishlistItem.user_id == user.id))).all()
        )
        if count >= 200:
            raise AppError("Your wishlist is full", code="WISHLIST_FULL")
        db.add(WishlistItem(user_id=user.id, product_id=product_id))
        await db.commit()
    return ok()


@router.delete("/me/wishlist/{product_id}", response_model=ApiResponse[None])
async def remove_wishlist(product_id: int, db: DbSession, user: CurrentUser) -> dict:
    item = await db.get(WishlistItem, {"user_id": user.id, "product_id": product_id})
    if item:
        await db.delete(item)
        await db.commit()
    return ok()
