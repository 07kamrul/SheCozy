"""Read-only admin dashboard and report endpoints. Every report also exports CSV via ?format=csv."""

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from app.core.deps import DbSession, require_permissions
from app.core.responses import ApiResponse, ok
from app.modules.reports import finance, service
from app.modules.reports.common import ReportParams, csv_response, report_params
from app.modules.reports.dashboard import dashboard_summary
from app.modules.reports.schemas import (
    CouponRow,
    CouponsReport,
    CourierRow,
    CouriersReport,
    CustomersReport,
    DashboardRange,
    DashboardSummary,
    FinanceLine,
    FinanceReport,
    InventoryReport,
    InventoryRow,
    ProductRow,
    ProductsReport,
    SalesReport,
    SalesRow,
    TopCustomerRow,
)
from app.modules.staff.customers import can_view_phone
from app.modules.users.models import User

router = APIRouter(prefix="/admin", tags=["admin-reports"])
_reports = require_permissions("reports.read")
Result = dict | StreamingResponse


@router.get("/dashboard/summary", response_model=ApiResponse[DashboardSummary])
async def get_dashboard(
    db: DbSession,
    range: DashboardRange = Query("7d"),
    _: User = Depends(require_permissions("dashboard.read")),
) -> dict:
    return ok(await dashboard_summary(db, range))


@router.get("/reports/sales", response_model=ApiResponse[SalesReport])
async def sales(
    db: DbSession, p: ReportParams = Depends(report_params), _: User = Depends(_reports)
) -> Result:
    report = await service.sales_report(db, p.period, p.group_by)
    return csv_response(report.rows, SalesRow, "sales") if p.format == "csv" else ok(report)


@router.get("/reports/products", response_model=ApiResponse[ProductsReport])
async def products(
    db: DbSession, p: ReportParams = Depends(report_params), _: User = Depends(_reports)
) -> Result:
    report = await service.products_report(db, p.period)
    return csv_response(report.rows, ProductRow, "products") if p.format == "csv" else ok(report)


@router.get("/reports/inventory", response_model=ApiResponse[InventoryReport])
async def inventory(
    db: DbSession, p: ReportParams = Depends(report_params), _: User = Depends(_reports)
) -> Result:
    report = await service.inventory_report(db)
    return csv_response(report.rows, InventoryRow, "inventory") if p.format == "csv" else ok(report)


@router.get("/reports/customers", response_model=ApiResponse[CustomersReport])
async def customers(
    db: DbSession, p: ReportParams = Depends(report_params), staff: User = Depends(_reports)
) -> Result:
    report = await service.customers_report(db, p.period, can_view_phone(staff))
    return (
        csv_response(report.top_customers, TopCustomerRow, "customers") if p.format == "csv" else ok(report)
    )


@router.get("/reports/couriers", response_model=ApiResponse[CouriersReport])
async def couriers(
    db: DbSession, p: ReportParams = Depends(report_params), _: User = Depends(_reports)
) -> Result:
    report = await service.couriers_report(db, p.period)
    return csv_response(report.rows, CourierRow, "couriers") if p.format == "csv" else ok(report)


@router.get("/reports/coupons", response_model=ApiResponse[CouponsReport])
async def coupons(
    db: DbSession, p: ReportParams = Depends(report_params), _: User = Depends(_reports)
) -> Result:
    report = await service.coupons_report(db, p.period)
    return csv_response(report.rows, CouponRow, "coupons") if p.format == "csv" else ok(report)


@router.get("/reports/finance", response_model=ApiResponse[FinanceReport])
async def finance_pnl(
    db: DbSession,
    p: ReportParams = Depends(report_params),
    _: User = Depends(require_permissions("reports.finance")),
) -> Result:
    report = await finance.finance_report(db, p.period)
    if p.format == "csv":
        return csv_response(finance.finance_lines(report), FinanceLine, "finance")
    return ok(report)


routers: tuple[APIRouter, ...] = (router,)
