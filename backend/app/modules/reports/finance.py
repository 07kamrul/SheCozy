"""Profit & loss report for a period (delivered orders) plus outstanding COD receivable."""

from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.content.models import Expense
from app.modules.orders.models import Order, OrderItem, Payment, Refund, Shipment
from app.modules.reports.common import DELIVERED, Period, dec, in_period
from app.modules.reports.schemas import ExpenseLine, FinanceLine, FinanceReport
from app.modules.reports.service import period_out

GATEWAY_FEE_RATE = Decimal("0.018")  # estimated blended gateway fee on prepaid (non-COD) payments
PAYMENT_SUCCEEDED = "succeeded"
REFUND_COMPLETED = "completed"
COD = "cod"
PAID = "paid"


async def _scalar(db: AsyncSession, stmt: object) -> Decimal:
    return dec((await db.execute(stmt)).scalar_one())  # type: ignore[call-overload]


async def _delivered_sales(db: AsyncSession, period: Period) -> tuple[Decimal, Decimal, Decimal]:
    stmt = select(
        func.sum(Order.subtotal), func.sum(Order.discount_total), func.sum(Order.shipping_fee)
    ).where(in_period(Order.created_at, period), Order.status == DELIVERED)
    gross, discounts, shipping = (await db.execute(stmt)).one()
    return dec(gross), dec(discounts), dec(shipping)


async def _expenses(db: AsyncSession, period: Period) -> list[ExpenseLine]:
    stmt = (
        select(Expense.category, func.sum(Expense.amount))
        .where(Expense.spent_on >= period.date_from, Expense.spent_on <= period.date_to)
        .group_by(Expense.category)
        .order_by(Expense.category)
    )
    return [ExpenseLine(category=c, amount=dec(a)) for c, a in (await db.execute(stmt)).all()]


@dataclass(frozen=True)
class _Costs:
    cogs: Decimal
    logistics: Decimal
    prepaid: Decimal
    refunds: Decimal
    cod_receivable: Decimal


async def _costs(db: AsyncSession, period: Period) -> _Costs:
    delivered_in_period = in_period(Order.created_at, period) & (Order.status == DELIVERED)
    return _Costs(
        cogs=await _scalar(
            db,
            select(func.sum(OrderItem.unit_cost * OrderItem.qty))
            .join(Order, Order.id == OrderItem.order_id)
            .where(delivered_in_period),
        ),
        logistics=await _scalar(
            db,
            select(func.sum(Shipment.delivery_charge + Shipment.cod_fee)).where(
                in_period(Shipment.created_at, period)
            ),
        ),
        prepaid=await _scalar(
            db,
            select(func.sum(Payment.amount)).where(
                in_period(Payment.created_at, period),
                Payment.status == PAYMENT_SUCCEEDED,
                Payment.method != COD,
            ),
        ),
        refunds=await _scalar(
            db,
            select(func.sum(Refund.amount)).where(
                in_period(Refund.created_at, period), Refund.status == REFUND_COMPLETED
            ),
        ),
        cod_receivable=await _scalar(
            db,
            select(func.sum(Order.grand_total)).where(
                Order.status == DELIVERED, Order.payment_method == COD, Order.payment_status != PAID
            ),
        ),
    )


async def finance_report(db: AsyncSession, period: Period) -> FinanceReport:
    gross, discounts, shipping = await _delivered_sales(db, period)
    costs = await _costs(db, period)
    expenses = await _expenses(db, period)
    expenses_total = sum((e.amount for e in expenses), dec(0))
    net_sales = gross - discounts + shipping
    gateway = dec(costs.prepaid * GATEWAY_FEE_RATE)
    return FinanceReport(
        period=period_out(period),
        gross_sales=gross,
        discounts=discounts,
        shipping_collected=shipping,
        net_sales=net_sales,
        cogs=costs.cogs,
        gross_profit=net_sales - costs.cogs,
        logistics_cost=costs.logistics,
        gateway_fees=gateway,
        refunds=costs.refunds,
        expenses=expenses,
        expenses_total=expenses_total,
        operating_profit=net_sales - costs.cogs - costs.logistics - gateway - costs.refunds - expenses_total,
        cod_receivable=costs.cod_receivable,
    )


def finance_lines(report: FinanceReport) -> list[FinanceLine]:
    """Flatten the P&L into metric/amount rows for CSV export."""
    scalar_fields = [
        "gross_sales",
        "discounts",
        "shipping_collected",
        "net_sales",
        "cogs",
        "gross_profit",
        "logistics_cost",
        "gateway_fees",
        "refunds",
    ]
    lines = [FinanceLine(metric=f, amount=getattr(report, f)) for f in scalar_fields]
    lines += [FinanceLine(metric=f"expense:{e.category}", amount=e.amount) for e in report.expenses]
    lines += [
        FinanceLine(metric=f, amount=getattr(report, f))
        for f in ("expenses_total", "operating_profit", "cod_receivable")
    ]
    return lines
