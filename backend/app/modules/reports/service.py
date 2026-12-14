"""Operational reports from SQL aggregates: sales, products, inventory, customers, couriers, coupons."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import mask_phone
from app.modules.catalog.models import Product, ProductVariant
from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import Order, OrderItem, ReturnItem, ReturnRequest, Shipment
from app.modules.promotions.models import Coupon, CouponRedemption
from app.modules.reports.common import (
    CANCELLED,
    DELIVERED,
    MAX_REPORT_ROWS,
    GroupBy,
    Period,
    bucket,
    dec,
    in_period,
    pct,
)
from app.modules.reports.schemas import (
    BreakdownRow,
    CouponRow,
    CouponsReport,
    CourierRow,
    CouriersReport,
    CustomersReport,
    InventoryReport,
    InventoryRow,
    InventoryTotals,
    PeriodOut,
    ProductRow,
    ProductsReport,
    SalesReport,
    SalesRow,
    SalesTotals,
    TopCustomerRow,
)
from app.modules.users.models import User

VELOCITY_DAYS = 30
TOP_CUSTOMERS = 10
SHIPMENT_DELIVERED = ("delivered", "partial_delivered")
SHIPMENT_RETURNED = "returned"
RETURN_REJECTED = "rejected"


def period_out(period: Period) -> PeriodOut:
    return PeriodOut(date_from=period.date_from, date_to=period.date_to)


def _booked(period: Period) -> Any:
    return in_period(Order.created_at, period) & (Order.status != CANCELLED)


def _aov(total: Decimal, orders: int) -> Decimal:
    return dec(total / orders) if orders else dec(0)


# --- Sales ---
async def sales_rows(db: AsyncSession, period: Period, group_by: GroupBy) -> list[SalesRow]:
    key = bucket(Order.created_at, group_by).label("period")
    delivered = Order.status == DELIVERED
    stmt = (
        select(
            key,
            func.count(Order.id),
            func.sum(Order.grand_total),
            func.sum(Order.grand_total).filter(delivered),
            func.count(Order.id).filter(delivered),
            func.sum(Order.discount_total),
            func.sum(Order.shipping_fee),
        )
        .where(_booked(period))
        .group_by(key)
        .order_by(key)
    )
    return [
        SalesRow(
            period=p,
            orders=n,
            booked_total=dec(booked),
            revenue=dec(revenue),
            delivered_orders=dn,
            discounts=dec(disc),
            shipping=dec(ship),
            aov=_aov(dec(booked), n),
        )
        for p, n, booked, revenue, dn, disc, ship in (await db.execute(stmt)).all()
    ]


async def _breakdown(db: AsyncSession, column: Any, period: Period) -> list[BreakdownRow]:
    stmt = (
        select(column, func.count(Order.id), func.sum(Order.grand_total))
        .where(_booked(period))
        .group_by(column)
        .order_by(func.count(Order.id).desc())
    )
    return [
        BreakdownRow(key=k or "unknown", orders=n, booked_total=dec(t))
        for k, n, t in (await db.execute(stmt))
    ]


def _sales_totals(rows: list[SalesRow]) -> SalesTotals:
    orders = sum(r.orders for r in rows)
    booked = sum((r.booked_total for r in rows), dec(0))
    return SalesTotals(
        orders=orders,
        booked_total=booked,
        revenue=sum((r.revenue for r in rows), dec(0)),
        delivered_orders=sum(r.delivered_orders for r in rows),
        discounts=sum((r.discounts for r in rows), dec(0)),
        shipping=sum((r.shipping for r in rows), dec(0)),
        aov=_aov(booked, orders),
    )


async def sales_report(db: AsyncSession, period: Period, group_by: GroupBy) -> SalesReport:
    rows = await sales_rows(db, period, group_by)
    return SalesReport(
        period=period_out(period),
        group_by=group_by,
        rows=rows,
        totals=_sales_totals(rows),
        by_payment_method=await _breakdown(db, Order.payment_method, period),
        by_source=await _breakdown(db, Order.source, period),
    )


# --- Products ---
def _returns_by_product(period: Period) -> Any:
    return (
        select(OrderItem.product_id.label("product_id"), func.sum(ReturnItem.qty).label("returned"))
        .join(ReturnItem, ReturnItem.order_item_id == OrderItem.id)
        .join(ReturnRequest, ReturnRequest.id == ReturnItem.return_request_id)
        .where(in_period(ReturnRequest.created_at, period), ReturnRequest.status != RETURN_REJECTED)
        .group_by(OrderItem.product_id)
        .subquery()
    )


async def product_rows(db: AsyncSession, period: Period, limit: int = MAX_REPORT_ROWS) -> list[ProductRow]:
    returns = _returns_by_product(period)
    units = func.sum(OrderItem.qty)
    stmt = (
        select(
            OrderItem.product_id,
            func.max(OrderItem.product_name),
            units,
            func.sum(OrderItem.line_total),
            func.sum(OrderItem.line_total).filter(Order.status == DELIVERED),
            func.coalesce(func.max(returns.c.returned), 0),
        )
        .join(Order, Order.id == OrderItem.order_id)
        .outerjoin(returns, returns.c.product_id == OrderItem.product_id)
        .where(_booked(period))
        .group_by(OrderItem.product_id)
        .order_by(units.desc(), OrderItem.product_id)
        .limit(limit)
    )
    return [
        ProductRow(
            product_id=pid,
            product_name=name,
            units=int(u),
            booked_sales=dec(booked),
            revenue=dec(rev),
            returned_units=int(ret),
            return_rate=pct(ret, u),
        )
        for pid, name, u, booked, rev, ret in (await db.execute(stmt)).all()
    ]


async def products_report(db: AsyncSession, period: Period) -> ProductsReport:
    return ProductsReport(period=period_out(period), rows=await product_rows(db, period))


# --- Inventory ---
def _sold_last_30_days() -> Any:
    since = datetime.now(UTC) - timedelta(days=VELOCITY_DAYS)
    return (
        select(OrderItem.variant_id.label("variant_id"), func.sum(OrderItem.qty).label("sold"))
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.created_at >= since, Order.status != CANCELLED)
        .group_by(OrderItem.variant_id)
        .subquery()
    )


def _inventory_row(row: Any) -> InventoryRow:
    variant_id, sku, name, on_hand, reserved, reorder, cost, sold = row
    available = int(on_hand) - int(reserved)
    daily = Decimal(int(sold)) / VELOCITY_DAYS
    cover = round(float(Decimal(max(available, 0)) / daily), 1) if daily else None
    return InventoryRow(
        variant_id=variant_id,
        sku=sku,
        product_name=name,
        on_hand=int(on_hand),
        reserved=int(reserved),
        available=available,
        reorder_point=int(reorder),
        cost_price=dec(cost),
        stock_value=dec(Decimal(int(on_hand)) * cost),
        sold_30d=int(sold),
        cover_days=cover,
        is_low_stock=available <= int(reorder),
    )


async def inventory_report(db: AsyncSession) -> InventoryReport:
    sold = _sold_last_30_days()
    stmt = (
        select(
            ProductVariant.id,
            ProductVariant.sku,
            Product.name_en,
            func.sum(InventoryLevel.on_hand),
            func.sum(InventoryLevel.reserved),
            func.sum(InventoryLevel.reorder_point),
            ProductVariant.cost_price,
            func.coalesce(func.max(sold.c.sold), 0),
        )
        .join(Product, Product.id == ProductVariant.product_id)
        .join(InventoryLevel, InventoryLevel.variant_id == ProductVariant.id)
        .outerjoin(sold, sold.c.variant_id == ProductVariant.id)
        .where(Product.deleted_at.is_(None))
        .group_by(ProductVariant.id, Product.name_en)
        .order_by(Product.name_en, ProductVariant.sku)
        .limit(MAX_REPORT_ROWS)
    )
    rows = [_inventory_row(r) for r in (await db.execute(stmt)).all()]
    totals = InventoryTotals(
        variants=len(rows),
        on_hand=sum(r.on_hand for r in rows),
        stock_value=sum((r.stock_value for r in rows), dec(0)),
        low_stock=sum(1 for r in rows if r.is_low_stock),
        out_of_stock=sum(1 for r in rows if r.available <= 0),
    )
    return InventoryReport(rows=rows, totals=totals)


# --- Customers ---
def _lifetime_by_phone() -> Any:
    return (
        select(
            Order.phone.label("phone"),
            func.min(Order.created_at).label("first_at"),
            func.count(Order.id).label("lifetime"),
        )
        .where(Order.status != CANCELLED)
        .group_by(Order.phone)
        .subquery()
    )


async def _customer_counts(db: AsyncSession, period: Period) -> tuple[int, int, int]:
    lifetime = _lifetime_by_phone()
    in_window = select(Order.phone).where(_booked(period)).distinct().subquery()
    stmt = (
        select(
            func.count(),
            func.count().filter(lifetime.c.first_at >= period.start),
            func.count().filter(lifetime.c.lifetime >= 2),
        )
        .select_from(in_window)
        .join(lifetime, lifetime.c.phone == in_window.c.phone)
    )
    total, new, repeat = (await db.execute(stmt)).one()
    return total, new, repeat


async def _top_customers(db: AsyncSession, period: Period, show_phone: bool) -> list[TopCustomerRow]:
    revenue = func.sum(Order.grand_total)
    stmt = (
        select(Order.phone, func.max(Order.customer_name), func.count(Order.id), revenue)
        .where(in_period(Order.created_at, period), Order.status == DELIVERED)
        .group_by(Order.phone)
        .order_by(revenue.desc())
        .limit(TOP_CUSTOMERS)
    )
    return [
        TopCustomerRow(
            phone=phone if show_phone else mask_phone(phone), name=name, orders=n, revenue=dec(total)
        )
        for phone, name, n, total in (await db.execute(stmt)).all()
    ]


async def customers_report(db: AsyncSession, period: Period, show_phone: bool) -> CustomersReport:
    total, new, repeat = await _customer_counts(db, period)
    accounts_stmt = select(func.count(User.id)).where(
        User.kind == "customer", in_period(User.created_at, period)
    )
    return CustomersReport(
        period=period_out(period),
        customers=total,
        new_customers=new,
        returning_customers=total - new,
        repeat_rate=pct(repeat, total),
        new_accounts=(await db.execute(accounts_stmt)).scalar_one(),
        top_customers=await _top_customers(db, period, show_phone),
    )


# --- Couriers ---
async def couriers_report(db: AsyncSession, period: Period) -> CouriersReport:
    delivered = func.count(Shipment.id).filter(Shipment.status.in_(SHIPMENT_DELIVERED))
    returned = func.count(Shipment.id).filter(Shipment.status == SHIPMENT_RETURNED)
    stmt = (
        select(
            Shipment.courier,
            func.count(Shipment.id),
            delivered,
            returned,
            func.sum(Shipment.delivery_charge),
            func.sum(Shipment.cod_fee),
        )
        .where(in_period(Shipment.created_at, period))
        .group_by(Shipment.courier)
        .order_by(func.count(Shipment.id).desc())
    )
    rows = [
        CourierRow(
            courier=c,
            shipments=n,
            delivered=d,
            returned=r,
            delivered_pct=pct(d, n),
            returned_pct=pct(r, n),
            delivery_charges=dec(charge),
            cod_fees=dec(fee),
        )
        for c, n, d, r, charge, fee in (await db.execute(stmt)).all()
    ]
    return CouriersReport(period=period_out(period), rows=rows)


# --- Coupons ---
async def coupons_report(db: AsyncSession, period: Period) -> CouponsReport:
    count = func.count(CouponRedemption.id)
    stmt = (
        select(Coupon.code, count, func.sum(CouponRedemption.discount_amount), func.sum(Order.grand_total))
        .join(Coupon, Coupon.id == CouponRedemption.coupon_id)
        .join(Order, Order.id == CouponRedemption.order_id)
        .where(in_period(CouponRedemption.created_at, period), Order.status != CANCELLED)
        .group_by(Coupon.code)
        .order_by(count.desc(), Coupon.code)
    )
    rows = [
        CouponRow(code=code, redemptions=n, discount_total=dec(disc), order_total=dec(total))
        for code, n, disc, total in (await db.execute(stmt)).all()
    ]
    return CouponsReport(
        period=period_out(period),
        rows=rows,
        total_redemptions=sum(r.redemptions for r in rows),
        total_discount=sum((r.discount_total for r in rows), dec(0)),
    )
