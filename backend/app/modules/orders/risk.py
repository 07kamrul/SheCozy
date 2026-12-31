"""COD fake-order / refusal risk scoring (0–100). Signals are additive and explainable."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.orders.models import Order

HIGH_VALUE = Decimal("3000")
HIGH_RISK_THRESHOLD = 60
MEDIUM_RISK_THRESHOLD = 30


@dataclass(frozen=True)
class RiskAssessment:
    score: int
    reasons: tuple[str, ...]

    @property
    def level(self) -> str:
        if self.score >= HIGH_RISK_THRESHOLD:
            return "high"
        return "medium" if self.score >= MEDIUM_RISK_THRESHOLD else "low"


async def assess(
    db: AsyncSession,
    phone: str,
    zone_code: str,
    grand_total: Decimal,
    payment_method: str,
    ip: str | None,
    own_order_id: int | None = None,
) -> RiskAssessment:
    """Looks at the earlier orders. An order that is saved already gives its id, so as not to count itself."""
    others = Order.id.is_distinct_from(own_order_id)
    history = (await db.execute(
        select(Order.status, func.count()).where(Order.phone == phone, others).group_by(Order.status)
    )).all()
    counts = {status: n for status, n in history}
    delivered = counts.get("delivered", 0)
    refused = counts.get("returned", 0) + counts.get("delivery_failed", 0)
    since = datetime.now(UTC) - timedelta(hours=24)
    recent = (
        await db.execute(select(func.count()).where(Order.phone == phone, Order.created_at >= since, others))
    ).scalar_one()
    ip_recent = 0
    if ip:
        ip_recent = (
            await db.execute(select(func.count()).where(Order.ip == ip, Order.created_at >= since, others))
        ).scalar_one()

    signals: list[tuple[bool, int, str]] = [
        (payment_method == "cod" and delivered == 0, 15, "first_cod_order"),
        (zone_code == "outside_dhaka", 10, "outside_dhaka"),
        (grand_total >= HIGH_VALUE, 15, "high_value"),
        (refused >= 1, 25, "previous_refusal"),
        (refused >= 2, 20, "repeat_refusals"),
        (recent >= 2, 15, "many_orders_24h"),
        (ip_recent >= 5, 15, "ip_velocity"),
        (delivered >= 3 and refused == 0, -30, "trusted_customer"),
    ]
    score = sum(weight for hit, weight, _ in signals if hit)
    reasons = tuple(name for hit, _, name in signals if hit)
    if payment_method != "cod":
        score = min(score, MEDIUM_RISK_THRESHOLD - 1)  # prepaid orders carry little refusal risk
    return RiskAssessment(score=max(0, min(score, 100)), reasons=reasons)
