"""Shared report plumbing: date ranges (Asia/Dhaka), period bucketing, number helpers and CSV export."""

import csv
import io
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import ColumnElement, Date, cast, func
from sqlalchemy.orm import InstrumentedAttribute

from app.core.errors import AppError

REPORT_TZ_NAME = "Asia/Dhaka"
REPORT_TZ = ZoneInfo(REPORT_TZ_NAME)
DEFAULT_RANGE_DAYS = 30
MAX_RANGE_DAYS = 366
MAX_REPORT_ROWS = 5000
CANCELLED = "cancelled"
DELIVERED = "delivered"
SHIPPED_PLUS = ("shipped", "delivered", "returned", "delivery_failed")
REFUSED = ("returned", "delivery_failed")
ZERO = Decimal("0")
CENT = Decimal("0.01")
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")

GroupBy = Literal["day", "week", "month"]
ReportFormat = Literal["json", "csv"]


def today_local() -> date:
    return datetime.now(REPORT_TZ).date()


@dataclass(frozen=True)
class Period:
    date_from: date
    date_to: date

    @property
    def start(self) -> datetime:
        return datetime.combine(self.date_from, time.min, tzinfo=REPORT_TZ)

    @property
    def end(self) -> datetime:
        return datetime.combine(self.date_to + timedelta(days=1), time.min, tzinfo=REPORT_TZ)

    @property
    def days(self) -> int:
        return (self.date_to - self.date_from).days + 1

    def previous(self) -> "Period":
        return Period(self.date_from - timedelta(days=self.days), self.date_from - timedelta(days=1))


@dataclass(frozen=True)
class ReportParams:
    period: Period
    group_by: GroupBy
    format: ReportFormat


def report_params(
    date_from: date | None = Query(None, description="YYYY-MM-DD (default: 30 days ago)"),
    date_to: date | None = Query(None, description="YYYY-MM-DD (default: today)"),
    group_by: GroupBy = Query("day"),
    format: ReportFormat = Query("json"),
) -> ReportParams:
    end = date_to or today_local()
    start = date_from or end - timedelta(days=DEFAULT_RANGE_DAYS - 1)
    if start > end:
        raise AppError("date_from must be on or before date_to", code="INVALID_DATE_RANGE")
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise AppError(f"Date range cannot exceed {MAX_RANGE_DAYS} days", code="INVALID_DATE_RANGE")
    return ReportParams(Period(start, end), group_by, format)


def in_period(column: InstrumentedAttribute[Any], period: Period) -> ColumnElement[bool]:
    return (column >= period.start) & (column < period.end)


def bucket(column: InstrumentedAttribute[Any], group_by: GroupBy) -> ColumnElement[date]:
    """Truncate a timestamptz to the local day/week/month start, as a DATE."""
    return cast(func.date_trunc(group_by, func.timezone(REPORT_TZ_NAME, column)), Date)


def dec(value: Any) -> Decimal:
    return Decimal(str(value)).quantize(CENT) if value is not None else ZERO.quantize(CENT)


def pct(numerator: float | Decimal | int, denominator: float | Decimal | int) -> float | None:
    if not denominator:
        return None
    return round(float(numerator) * 100 / float(denominator), 1)


def change_pct(current: float | Decimal | int, previous: float | Decimal | int) -> float | None:
    if not previous:
        return None
    return round((float(current) - float(previous)) * 100 / float(previous), 1)


# --- CSV ---
def _cell(value: Any) -> Any:
    if value is None:
        return ""
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, str) and value.startswith(_CSV_FORMULA_PREFIXES):
        return f"'{value}"  # neutralize spreadsheet formula injection
    return value


def csv_lines(rows: Sequence[Mapping[str, Any]], columns: Sequence[str]) -> Iterator[str]:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(columns)
    for row in rows:
        writer.writerow([_cell(row.get(col)) for col in columns])
    yield buffer.getvalue()


def csv_response(rows: Sequence[BaseModel], model: type[BaseModel], filename: str) -> StreamingResponse:
    columns = list(model.model_fields)
    data = [r.model_dump() for r in rows]
    return StreamingResponse(
        csv_lines(data, columns),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}.csv"'},
    )
