"""Report and dashboard response schemas. Money is Decimal; percentages are floats (1 decimal)."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

ZERO = Decimal("0")


class PeriodOut(BaseModel):
    date_from: date
    date_to: date


# --- Sales ---
class SalesRow(BaseModel):
    period: date
    orders: int = 0
    booked_total: Decimal = ZERO
    revenue: Decimal = ZERO
    delivered_orders: int = 0
    discounts: Decimal = ZERO
    shipping: Decimal = ZERO
    aov: Decimal = ZERO


class SalesTotals(BaseModel):
    orders: int = 0
    booked_total: Decimal = ZERO
    revenue: Decimal = ZERO
    delivered_orders: int = 0
    discounts: Decimal = ZERO
    shipping: Decimal = ZERO
    aov: Decimal = ZERO


class BreakdownRow(BaseModel):
    key: str
    orders: int
    booked_total: Decimal


class SalesReport(BaseModel):
    period: PeriodOut
    group_by: str
    rows: list[SalesRow]
    totals: SalesTotals
    by_payment_method: list[BreakdownRow]
    by_source: list[BreakdownRow]


# --- Products ---
class ProductRow(BaseModel):
    product_id: int
    product_name: str
    units: int = 0
    booked_sales: Decimal = ZERO
    revenue: Decimal = ZERO
    returned_units: int = 0
    return_rate: float | None = None


class ProductsReport(BaseModel):
    period: PeriodOut
    rows: list[ProductRow]


# --- Inventory ---
class InventoryRow(BaseModel):
    variant_id: int
    sku: str
    product_name: str
    on_hand: int
    reserved: int
    available: int
    reorder_point: int
    cost_price: Decimal
    stock_value: Decimal
    sold_30d: int
    cover_days: float | None
    is_low_stock: bool


class InventoryTotals(BaseModel):
    variants: int = 0
    on_hand: int = 0
    stock_value: Decimal = ZERO
    low_stock: int = 0
    out_of_stock: int = 0


class InventoryReport(BaseModel):
    rows: list[InventoryRow]
    totals: InventoryTotals


# --- Customers ---
class TopCustomerRow(BaseModel):
    phone: str
    name: str
    orders: int
    revenue: Decimal


class CustomersReport(BaseModel):
    period: PeriodOut
    customers: int = 0
    new_customers: int = 0
    returning_customers: int = 0
    repeat_rate: float | None = None
    new_accounts: int = 0
    top_customers: list[TopCustomerRow] = Field(default_factory=list)


# --- Couriers ---
class CourierRow(BaseModel):
    courier: str
    shipments: int
    delivered: int
    returned: int
    delivered_pct: float | None
    returned_pct: float | None
    delivery_charges: Decimal
    cod_fees: Decimal


class CouriersReport(BaseModel):
    period: PeriodOut
    rows: list[CourierRow]


# --- Coupons ---
class CouponRow(BaseModel):
    code: str
    redemptions: int
    discount_total: Decimal
    order_total: Decimal


class CouponsReport(BaseModel):
    period: PeriodOut
    rows: list[CouponRow]
    total_redemptions: int = 0
    total_discount: Decimal = ZERO


# --- Finance ---
class ExpenseLine(BaseModel):
    category: str
    amount: Decimal


class FinanceLine(BaseModel):
    metric: str
    amount: Decimal


class FinanceReport(BaseModel):
    period: PeriodOut
    gross_sales: Decimal
    discounts: Decimal
    shipping_collected: Decimal
    net_sales: Decimal
    cogs: Decimal
    gross_profit: Decimal
    logistics_cost: Decimal
    gateway_fees: Decimal
    refunds: Decimal
    expenses: list[ExpenseLine]
    expenses_total: Decimal
    operating_profit: Decimal
    cod_receivable: Decimal


# --- Dashboard ---
DashboardRange = Literal["today", "7d", "30d"]


class Kpi(BaseModel):
    value: int | Decimal | float | None
    previous: int | Decimal | float | None = None
    change_pct: float | None = None


class SeriesPoint(BaseModel):
    date: date
    orders: int = 0
    booked_total: Decimal = ZERO
    revenue: Decimal = ZERO


class TopProduct(BaseModel):
    product_id: int
    product_name: str
    units: int
    revenue: Decimal


class DashboardAlerts(BaseModel):
    pending_confirmation: int = 0
    low_stock_count: int = 0
    pending_returns: int = 0
    unanswered_questions: int = 0
    reviews_to_moderate: int = 0
    high_risk_orders: int = 0


class DashboardSummary(BaseModel):
    range: DashboardRange
    period: PeriodOut
    kpis: dict[str, Kpi]
    sales_series: list[SeriesPoint]
    orders_by_status: dict[str, int]
    top_products: list[TopProduct]
    alerts: DashboardAlerts
