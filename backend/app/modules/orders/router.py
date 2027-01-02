"""Customer checkout and order endpoints."""

from fastapi import APIRouter, Depends, Header, Query, Request

from app.core.deps import CartToken, CurrentUser, DbSession, OptionalUser
from app.core.errors import NotFound
from app.core.rate_limit import client_ip, ip_limiter
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.cart import service as cart_service
from app.modules.orders import checkout, service
from app.modules.orders.bangla import order_for_customer
from app.modules.orders.schemas import (
    CancelIn,
    OrderOut,
    OrderSummary,
    PaymentMethod,
    PlaceOrderIn,
    PlaceOrderOut,
    QuoteIn,
    QuoteOut,
    TrackOut,
)
from app.modules.payments.providers import available_methods

router = APIRouter(tags=["orders"])


@router.get("/checkout/payment-methods", response_model=ApiResponse[list[PaymentMethod]])
async def payment_methods() -> dict:
    """Ways to pay that work right now, for the checkout to offer."""
    return ok(available_methods())


@router.post("/checkout/quote", response_model=ApiResponse[QuoteOut])
async def quote(body: QuoteIn, db: DbSession, user: OptionalUser, token: CartToken = None) -> dict:
    explicit = body.items or ([body.buy_now] if body.buy_now else None)
    cart = None if explicit else await cart_service.get_cart(db, token, user, create=False)
    return ok(await checkout.quote(db, cart, user, body.area_id, body.payment_method, body.phone,
                                   body.coupon_code, body.buy_now, explicit_lines=explicit))


@router.post("/orders", response_model=ApiResponse[PlaceOrderOut], status_code=201,
             dependencies=[Depends(ip_limiter("orders", 20, 3600))])
async def place_order(
    body: PlaceOrderIn, request: Request, db: DbSession, user: OptionalUser, token: CartToken = None,
    idempotency_key: str | None = Header(None, alias="Idempotency-Key", max_length=64),
) -> dict:
    explicit = body.items or ([body.buy_now] if body.buy_now else None)
    cart = None if explicit else await cart_service.get_cart(db, token, user, create=False)
    source = "app" if request.headers.get("x-client") == "app" else "web"
    cmd = checkout.PlaceCommand(
        customer=body.customer, address=body.address, payment_method=body.payment_method, note=body.note,
        coupon_code=body.coupon_code, lines=explicit, source=source,
        idempotency_key=idempotency_key, otp_token=body.otp_token, affiliate_code=body.affiliate_code,
        ip=client_ip(request),
    )
    order = await checkout.place_order(db, cmd, cart, user)
    action = await checkout.start_payment(db, order)
    order = await service.get_by_code(db, order.code)
    return ok(PlaceOrderOut(order=await order_for_customer(db, order), payment_action=action))


@router.get("/orders/track", response_model=ApiResponse[TrackOut],
            dependencies=[Depends(ip_limiter("track", 30, 600))])
async def track(
    db: DbSession, code: str = Query(..., max_length=20), phone: str = Query(..., max_length=16)
) -> dict:
    return ok(await service.track(db, code, phone))


@router.get("/me/orders", response_model=ApiResponse[list[OrderSummary]])
async def my_orders(user: CurrentUser, db: DbSession, page: PageParams = Depends()) -> dict:
    rows, total = await service.list_for_user(db, user.id, page)
    return paged(rows, page, total)


@router.get("/me/orders/{code}", response_model=ApiResponse[OrderOut])
async def my_order(code: str, user: CurrentUser, db: DbSession) -> dict:
    order = await service.get_by_code(db, code)
    if order.user_id != user.id:
        raise NotFound("Order not found")
    return ok(await order_for_customer(db, order))


@router.post("/me/orders/{code}/cancel", response_model=ApiResponse[OrderOut])
async def cancel(code: str, body: CancelIn, user: CurrentUser, db: DbSession) -> dict:
    order = await service.customer_cancel(db, code, user.id, body.reason)
    return ok(await order_for_customer(db, order))
