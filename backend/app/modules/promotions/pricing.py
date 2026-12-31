"""Effective selling price: variant price minus any active flash-deal/campaign discount."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.promotions.models import Campaign, CampaignProduct

ONE = Decimal("1")
HUNDRED = Decimal("100")


@dataclass(frozen=True)
class Price:
    price: Decimal
    compare_at: Decimal | None

    @property
    def discount_percent(self) -> int:
        if not self.compare_at or self.compare_at <= self.price:
            return 0
        return int(
            ((self.compare_at - self.price) / self.compare_at * HUNDRED).to_integral_value(ROUND_HALF_UP)
        )


def whole_taka(value: Decimal) -> Decimal:
    return value.quantize(ONE, rounding=ROUND_HALF_UP).quantize(Decimal("0.01"))


async def campaign_discounts(db: AsyncSession, product_ids: Iterable[int]) -> dict[int, Decimal]:
    """Highest active campaign discount percent per product."""
    ids = list(set(product_ids))
    if not ids:
        return {}
    now = datetime.now(UTC)
    rows = await db.execute(
        select(CampaignProduct.product_id, CampaignProduct.discount_percent)
        .join(Campaign, Campaign.id == CampaignProduct.campaign_id)
        .where(
            CampaignProduct.product_id.in_(ids),
            CampaignProduct.discount_percent.is_not(None),
            Campaign.is_active.is_(True),
            or_(Campaign.starts_at.is_(None), Campaign.starts_at <= now),
            and_(or_(Campaign.ends_at.is_(None), Campaign.ends_at > now)),
        )
    )
    best: dict[int, Decimal] = {}
    for pid, pct in rows.all():
        if pct is not None:
            best[pid] = max(best.get(pid, Decimal("0")), pct)
    return best


def effective_price(price: Decimal, compare_at: Decimal | None, discount_pct: Decimal | None) -> Price:
    if discount_pct and discount_pct > 0:
        discounted = whole_taka(price * (ONE - discount_pct / HUNDRED))
        reference = max(price, compare_at or price)
        return Price(price=discounted, compare_at=reference)
    return Price(price=price, compare_at=compare_at if compare_at and compare_at > price else None)
