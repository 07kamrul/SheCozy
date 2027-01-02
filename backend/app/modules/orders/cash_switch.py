"""Change an order that is not paid yet from online payment to cash on delivery."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict
from app.modules.locations.models import ShippingZone
from app.modules.notifications.service import notify_order_event
from app.modules.orders import checkout, risk
from app.modules.orders.models import Order, OrderStatusHistory
from app.modules.orders.notes import CHANGED_TO_CASH
from app.modules.users.models import User


async def switch_to_cod(db: AsyncSession, order: Order, user: User | None, otp_token: str | None) -> Order:
    """Asks for the same as an order placed with cash: a code by SMS when it is large, staff when it is risky.

    Otherwise anyone could avoid both by choosing online payment first.
    """
    if order.payment_status == "paid" or order.status not in ("pending", "on_hold"):
        raise Conflict("Payment method can no longer be changed", code="NOT_CHANGEABLE")
    await checkout.require_verified_phone("cod", order.grand_total, order.phone, user, otp_token)
    zone = await db.get_one(ShippingZone, order.shipping_zone_id)
    assessment = await risk.assess(
        db, order.phone, zone.code, order.grand_total, "cod", order.ip, own_order_id=order.id
    )
    order.risk_score, order.risk_reasons = assessment.score, list(assessment.reasons)
    order.payment_method, order.payment_status = "cod", "unpaid"
    order.history.append(
        OrderStatusHistory(
            from_status=order.status,
            to_status=order.status,
            note=CHANGED_TO_CASH,
            is_note_public=True,
            actor_type="customer",
        )
    )
    if assessment.level == "high" and order.status == "pending":
        checkout.hold(order)
    await db.commit()
    notify_order_event(order, "order_placed")
    return order
