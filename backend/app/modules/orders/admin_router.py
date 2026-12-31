"""Admin order management: list, detail, phone orders, status changes, invoices, customer history."""

import html
from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import HTMLResponse
from sqlalchemy import func, select

from app.core.audit import record_audit
from app.core.deps import DbSession, require_permissions
from app.core.errors import AppError
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.security import normalize_phone
from app.modules.content.store_profile import store_profile
from app.modules.notifications.service import notify_order_event
from app.modules.orders import checkout, service
from app.modules.orders.models import Order
from app.modules.orders.schemas import (
    AdminOrderOut,
    AdminOrderRow,
    AdminOrderUpdate,
    AdminPlaceOrderIn,
    BulkStatusIn,
    StatusChangeIn,
)
from app.modules.orders.state import NOTIFY_ON
from app.modules.users.models import User

router = APIRouter(prefix="/admin/orders", tags=["admin-orders"])
READ = require_permissions("orders.read")
WRITE = require_permissions("orders.write")
STATUS = require_permissions("orders.update_status")


def _can_view_phone(user: User) -> bool:
    return any(r.name == "super_admin" for r in user.roles) or "customers.view_phone" in user.permission_codes


@router.get("", response_model=ApiResponse[list[AdminOrderRow]])
async def list_orders(
    db: DbSession, page: PageParams = Depends(), status: str | None = None,
    q: str | None = Query(None, max_length=60), date_from: date | None = None, date_to: date | None = None,
    source: str | None = None, payment_method: str | None = None, high_risk: bool = False,
    user: User = Depends(READ),
) -> dict:
    rows, total = await service.admin_list(
        db,
        page,
        _can_view_phone(user),
        status=status,
        q=q,
        date_from=date_from,
        date_to=date_to,
        source=source,
        payment_method=payment_method,
        high_risk=high_risk,
    )
    counts = dict((await db.execute(select(Order.status, func.count()).group_by(Order.status))).all())
    return paged(rows, page, total, {"status_counts": counts})


@router.get("/{code}", response_model=ApiResponse[AdminOrderOut])
async def get_order(code: str, db: DbSession, _: User = Depends(READ)) -> dict:
    return ok(AdminOrderOut.model_validate(await service.get_by_code(db, code)))


@router.post("", response_model=ApiResponse[AdminOrderOut], status_code=201)
async def phone_order(body: AdminPlaceOrderIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    cmd = checkout.PlaceCommand(
        customer=body.customer, address=body.address, payment_method=body.payment_method, note=body.note,
        coupon_code=body.coupon_code, lines=body.items, source=body.source, idempotency_key=None,
        otp_token=None, affiliate_code=None, ip=None, skip_otp=True,
    )
    order = await checkout.place_order(db, cmd, None, None)
    order.history[-1].actor_id = user.id
    after = {"source": order.source, "payment_method": order.payment_method, "total": str(order.grand_total)}
    record_audit(db, user.id, "create", "order", order.code, after=after)
    await db.commit()
    return ok(AdminOrderOut.model_validate(await service.get_by_code(db, order.code)))


@router.patch("/{code}", response_model=ApiResponse[AdminOrderOut])
async def update_order(code: str, body: AdminOrderUpdate, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(AdminOrderOut.model_validate(await service.admin_update(db, code, body, user.id)))


# Registered before /{code}/status, which would otherwise match "bulk" as an order code.
@router.post("/bulk/status", response_model=ApiResponse[dict])
async def bulk_status(body: BulkStatusIn, db: DbSession, user: User = Depends(STATUS)) -> dict:
    updated, failed = [], {}
    for code in body.codes:
        try:
            order = await service.get_by_code(db, code, for_update=True)
            await service.transition(db, order, body.to, "staff", user.id, body.note)
            await db.commit()
            updated.append(code)
            if body.to in NOTIFY_ON:
                notify_order_event(order, NOTIFY_ON[body.to])
        except AppError as exc:
            await db.rollback()
            failed[code] = exc.message
    return ok({"updated": updated, "failed": failed})


@router.post("/{code}/status", response_model=ApiResponse[AdminOrderOut])
async def change_status(code: str, body: StatusChangeIn, db: DbSession, user: User = Depends(STATUS)) -> dict:
    order = await service.change_status(
        db, code, body.to, "staff", user.id, body.note, is_note_public=body.is_note_public
    )
    return ok(AdminOrderOut.model_validate(order))


@router.get("/{code}/customer-history", response_model=ApiResponse[dict])
async def customer_history(code: str, db: DbSession, _: User = Depends(READ)) -> dict:
    order = await service.get_by_code(db, code)
    rows = dict((await db.execute(select(Order.status, func.count()).where(Order.phone == order.phone)
                                  .group_by(Order.status))).all())
    delivered = rows.get("delivered", 0)
    refused = rows.get("returned", 0) + rows.get("delivery_failed", 0)
    finished = delivered + refused
    return ok({"phone": order.phone, "orders_by_status": rows, "delivered": delivered, "refused": refused,
               "success_ratio": round(delivered / finished, 2) if finished else None})


def _invoice_rows(order: Order) -> str:
    return "".join(
        f"<tr><td>{html.escape(i.sku)}</td><td>{html.escape(i.variant_label)}</td><td>{i.qty}</td>"
        f"<td>{i.unit_price:,.0f}</td><td>{i.line_total:,.0f}</td></tr>" for i in order.items
    )


@router.get("/{code}/invoice", response_class=HTMLResponse)
async def invoice(code: str, db: DbSession, _: User = Depends(READ)) -> HTMLResponse:
    """Printable invoice. Item lines show SKU + size/color only (discreet packaging slip)."""
    order = await service.get_by_code(db, code)
    store = await store_profile(db)
    contacts = ", ".join(store[key] for key in ("name_en", "phone", "email") if store[key])
    body = f"""<!doctype html><html><head><meta charset="utf-8"><title>Invoice {order.code}</title>
<style>body{{font-family:Arial,sans-serif;font-size:13px;margin:24px}}table{{width:100%;border-collapse:collapse}}
td,th{{border:1px solid #ccc;padding:6px;text-align:left}}.r{{text-align:right}}</style></head><body>
<h2>Invoice #{order.code}</h2><p>Date: {order.created_at:%d %b %Y}</p>
<p><b>Deliver to:</b> {html.escape(order.customer_name)}<br>{html.escape(normalize_phone(order.phone))}<br>
{html.escape(order.address_text)}</p>
<table><tr><th>SKU</th><th>Option</th><th>Qty</th><th>Price</th><th>Total</th></tr>{_invoice_rows(order)}</table>
<p class="r">Subtotal: Tk {order.subtotal:,.0f}<br>Discount: Tk {order.discount_total:,.0f}<br>
Delivery: Tk {order.shipping_fee:,.0f}<br><b>Total: Tk {order.grand_total:,.0f}</b><br>
<b>Collect on delivery: Tk {order.amount_due:,.0f}</b></p>
<p style="font-size:11px">Questions? {html.escape(contacts)}</p>
<script>window.print()</script></body></html>"""
    return HTMLResponse(body)
