"""Shipment booking, courier status webhooks and COD remittance reconciliation."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.modules.locations.models import ShippingZone
from app.modules.notifications.service import notify_order_event
from app.modules.orders import service as orders
from app.modules.orders.models import Order, Payment, Shipment, ShipmentEvent
from app.modules.orders.state import NOTIFY_ON, can_transition
from app.modules.shipping.couriers import STEADFAST_STATUS_MAP, ParcelRequest, courier_for

COD_FEE_RATE = Decimal("0.01")
BOOKABLE = ("confirmed", "processing")


async def book(
    db: AsyncSession, code: str, courier_name: str, actor_id: int, tracking_code: str | None = None
) -> Shipment:
    order = await orders.get_by_code(db, code, for_update=True)
    if order.status not in BOOKABLE:
        raise Conflict("Only confirmed orders can be booked with a courier", code="NOT_BOOKABLE")
    if any(s.status not in ("cancelled", "returned") for s in order.shipments):
        raise Conflict("This order already has an active shipment", code="ALREADY_BOOKED")
    zone = await db.get(ShippingZone, order.shipping_zone_id)
    cod = order.amount_due
    parcel = ParcelRequest(
        invoice=order.code,
        recipient_name=order.customer_name,
        recipient_phone=order.phone,
        recipient_address=order.address_text,
        cod_amount=cod,
        note=order.customer_note,
        zone_code=zone.code if zone else "outside_dhaka",
    )
    cons = await courier_for(courier_name).create(parcel)
    shipment = Shipment(
        order_id=order.id,
        courier=courier_name,
        consignment_id=cons.consignment_id,
        tracking_code=tracking_code or cons.tracking_code,
        status="booked",
        cod_amount=cod,
        delivery_charge=cons.delivery_charge,
        cod_fee=(cod * COD_FEE_RATE).quantize(Decimal("0.01")),
    )
    shipment.events = [
        ShipmentEvent(courier_status="booked", mapped_status="booked", message="Booked with courier")
    ]
    db.add(shipment)
    if order.status == "confirmed":
        await orders.transition(db, order, "processing", "staff", actor_id, f"Booked with {courier_name}")
    record_audit(db, actor_id, "shipment_book", "order", order.code, after={"courier": courier_name})
    await db.commit()
    return shipment


@dataclass(frozen=True)
class CourierUpdate:
    consignment_id: str
    courier_status: str
    message: str | None
    delivery_charge: Decimal | None


def _resolve_status(courier: str, courier_status: str) -> tuple[str, str | None]:
    if courier == "steadfast":
        return STEADFAST_STATUS_MAP.get(courier_status, ("in_transit", None))
    return {"delivered": ("delivered", "delivered"), "returned": ("returned", "delivery_failed")}.get(
        courier_status, ("in_transit", "shipped")
    )


async def apply_courier_update(db: AsyncSession, courier: str, update: CourierUpdate) -> Shipment:
    shipment = (
        await db.execute(
            select(Shipment)
            .where(Shipment.consignment_id == update.consignment_id, Shipment.courier == courier)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if shipment is None:
        raise NotFound("Unknown consignment")
    mapped, order_target = _resolve_status(courier, update.courier_status)
    shipment.events.append(
        ShipmentEvent(
            shipment_id=shipment.id,
            courier_status=update.courier_status,
            mapped_status=mapped,
            message=update.message,
        )
    )
    shipment.status = mapped
    if update.delivery_charge is not None:
        shipment.delivery_charge = update.delivery_charge
    if mapped in ("delivered", "partial_delivered"):
        shipment.delivered_at = datetime.now(UTC)
    order = await db.get(Order, shipment.order_id)
    notify = None
    if order and order_target:
        notify = await _advance_order(db, order, order_target, update.courier_status)
    await db.commit()
    if order and notify:
        notify_order_event(order, notify)
    return shipment


async def _advance_order(db: AsyncSession, order: Order, target: str, courier_status: str) -> str | None:
    """Walk the order forward (processing → shipped → delivered) as courier events arrive."""
    path = {
        "shipped": ["shipped"],
        "delivered": ["shipped", "delivered"],
        "delivery_failed": ["shipped", "delivery_failed"],
    }[target]
    notify = None
    for step in path:
        if order.status == step:
            continue
        if can_transition(order.status, step):
            await orders.transition(db, order, step, "courier", None, f"Courier: {courier_status}")
            notify = NOTIFY_ON.get(step, notify)
    return notify


@dataclass(frozen=True)
class RemittanceLine:
    consignment_id: str
    amount: Decimal
    reference: str | None


async def reconcile_remittance(
    db: AsyncSession, lines: list[RemittanceLine], actor_id: int
) -> dict[str, list[str]]:
    matched, mismatched, unknown = [], [], []
    # Locked, in one order, so that the same list uploaded twice at once does not record its money twice.
    stmt = (
        select(Shipment)
        .where(Shipment.consignment_id.in_({line.consignment_id for line in lines}))
        .order_by(Shipment.id)
        .with_for_update()
    )
    shipments = {shipment.consignment_id: shipment for shipment in (await db.execute(stmt)).scalars()}
    for line in lines:
        shipment = shipments.get(line.consignment_id)
        if shipment is None:
            unknown.append(line.consignment_id)
            continue
        if shipment.remitted_at is not None:
            matched.append(line.consignment_id)
            continue
        if line.amount != shipment.cod_amount:
            mismatched.append(line.consignment_id)
        order = await db.get(Order, shipment.order_id)
        shipment.remitted_at, shipment.remittance_ref = datetime.now(UTC), line.reference
        if order and order.payment_method == "cod" and line.amount > 0:
            if line.amount >= order.amount_due:
                order.payment_status = "paid"
            db.add(
                Payment(
                    order_id=order.id,
                    method="cod_remittance",
                    amount=line.amount,
                    status="succeeded",
                    provider_ref=f"remit-{uuid.uuid4().hex[:10]}",
                    provider_txn_id=None,
                    paid_at=datetime.now(UTC),
                )
            )
        matched.append(line.consignment_id)
    record_audit(
        db,
        actor_id,
        "cod_remittance",
        "shipment",
        None,
        after={"matched": len(matched), "mismatched": mismatched, "unknown": unknown},
    )
    await db.commit()
    return {"matched": matched, "mismatched": mismatched, "unknown": unknown}


async def cancel_shipment(db: AsyncSession, shipment_id: int, actor_id: int) -> Shipment:
    shipment = await db.get(Shipment, shipment_id)
    if shipment is None:
        raise NotFound("Shipment not found")
    if shipment.status not in ("booked",):
        raise AppError("Only shipments not yet picked up can be cancelled", code="NOT_CANCELLABLE")
    shipment.status = "cancelled"
    shipment.events.append(
        ShipmentEvent(
            shipment_id=shipment.id,
            courier_status="cancelled",
            mapped_status="cancelled",
            message="Cancelled by staff",
        )
    )
    record_audit(db, actor_id, "shipment_cancel", "shipment", shipment_id)
    await db.commit()
    return shipment
