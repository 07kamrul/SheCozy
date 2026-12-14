"""Admin dashboard summary: KPIs with previous-period change, charts data and action queues."""

from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import ProductQuestion, ProductVariant, Review
from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import Order, ReturnRequest
from app.modules.reports.common import (
    CANCELLED,
    DELIVERED,
    REFUSED,
    SHIPPED_PLUS,
    Period,
    change_pct,
    dec,
    in_period,
    pct,
    today_local,
)
from app.modules.reports.schemas import (
    DashboardAlerts,
    DashboardRange,
    DashboardSummary,
    Kpi,
    SeriesPoint,
    TopProduct,
)
from app.modules.reports.service import period_out, product_rows, sales_rows
from app.modules.users.models import User

RANGE_DAYS: dict[str, int] = {"today": 1, "7d": 7, "30d": 30}
HIGH_RISK_SCORE = 60
RISK_REVIEW_STATUSES = ("pending", "on_hold")
PENDING_RETURN_STATUSES = ("requested", "approved", "pickup_scheduled", "received", "inspected")
TOP_PRODUCTS = 10


def range_period(range_: DashboardRange) -> Period:
    today = today_local()
    return Period(today - timedelta(days=RANGE_DAYS[range_] - 1), today)


async def _raw_kpis(db: AsyncSession, period: Period) -> dict[str, Any]:
    booked, delivered = Order.status != CANCELLED, Order.status == DELIVERED
    stmt = select(
        func.count(Order.id).filter(booked),
        func.sum(Order.grand_total).filter(booked),
        func.sum(Order.grand_total).filter(delivered),
        func.count(Order.id).filter(delivered),
        func.count(Order.id).filter(Order.status.in_(SHIPPED_PLUS)),
        func.count(Order.id).filter(Order.status.in_(REFUSED)),
    ).where(in_period(Order.created_at, period))
    orders, booked_total, revenue, delivered_n, shipped, refused = (await db.execute(stmt)).one()
    new_customers = (
        await db.execute(
            select(func.count(User.id)).where(User.kind == "customer", in_period(User.created_at, period))
        )
    ).scalar_one()
    booked_total = dec(booked_total)
    return {
        "revenue": dec(revenue),
        "orders": orders,
        "aov": dec(booked_total / orders) if orders else dec(0),
        "new_customers": new_customers,
        "delivered_rate": pct(delivered_n, shipped),
        "refusal_rate": pct(refused, shipped),
    }


async def _kpis(db: AsyncSession, period: Period, pending: int) -> dict[str, Kpi]:
    current = await _raw_kpis(db, period)
    previous = await _raw_kpis(db, period.previous())
    kpis = {
        name: Kpi(
            value=value,
            previous=previous[name],
            change_pct=change_pct(value, previous[name]) if value is not None else None,
        )
        for name, value in current.items()
    }
    return {**kpis, "pending_confirmation": Kpi(value=pending)}


async def _series(db: AsyncSession, period: Period) -> list[SeriesPoint]:
    by_day = {r.period: r for r in await sales_rows(db, period, "day")}
    points = []
    for offset in range(period.days):
        day = period.date_from + timedelta(days=offset)
        row = by_day.get(day)
        points.append(
            SeriesPoint(
                date=day,
                orders=row.orders if row else 0,
                booked_total=row.booked_total if row else dec(0),
                revenue=row.revenue if row else dec(0),
            )
        )
    return points


async def _orders_by_status(db: AsyncSession, period: Period) -> dict[str, int]:
    stmt = (
        select(Order.status, func.count(Order.id))
        .where(in_period(Order.created_at, period))
        .group_by(Order.status)
    )
    return {status: n for status, n in (await db.execute(stmt)).all()}


def _count(model: Any, *conditions: Any) -> Any:
    return select(func.count()).select_from(model).where(*conditions).scalar_subquery()


async def _alerts(db: AsyncSession) -> DashboardAlerts:
    low_stock = (
        select(func.count())
        .select_from(InventoryLevel)
        .join(ProductVariant, ProductVariant.id == InventoryLevel.variant_id)
        .where(
            ProductVariant.is_active.is_(True),
            InventoryLevel.on_hand - InventoryLevel.reserved <= InventoryLevel.reorder_point,
        )
        .scalar_subquery()
    )
    stmt = select(
        _count(Order, Order.status == "pending"),
        low_stock,
        _count(ReturnRequest, ReturnRequest.status.in_(PENDING_RETURN_STATUSES)),
        _count(ProductQuestion, ProductQuestion.status == "pending"),
        _count(Review, Review.status == "pending"),
        _count(Order, Order.risk_score >= HIGH_RISK_SCORE, Order.status.in_(RISK_REVIEW_STATUSES)),
    )
    values = (await db.execute(stmt)).one()
    return DashboardAlerts(**dict(zip(DashboardAlerts.model_fields, values, strict=True)))


async def dashboard_summary(db: AsyncSession, range_: DashboardRange) -> DashboardSummary:
    period = range_period(range_)
    alerts = await _alerts(db)
    top = await product_rows(db, period, limit=TOP_PRODUCTS)
    return DashboardSummary(
        range=range_,
        period=period_out(period),
        kpis=await _kpis(db, period, alerts.pending_confirmation),
        sales_series=await _series(db, period),
        orders_by_status=await _orders_by_status(db, period),
        top_products=[
            TopProduct(product_id=p.product_id, product_name=p.product_name, units=p.units, revenue=p.revenue)
            for p in top
        ],
        alerts=alerts,
    )
