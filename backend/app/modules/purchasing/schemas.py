"""Purchasing schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.core.responses import Schema


class SupplierIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    contact_person: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=20)
    email: str | None = Field(None, max_length=120)
    address: str | None = Field(None, max_length=255)
    payment_terms: str | None = Field(None, max_length=120)
    lead_time_days: int = Field(7, ge=0, le=180)
    notes: str | None = None
    is_active: bool = True


class SupplierUpdate(BaseModel):
    name: str | None = Field(None, min_length=2, max_length=120)
    contact_person: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=20)
    email: str | None = Field(None, max_length=120)
    address: str | None = Field(None, max_length=255)
    payment_terms: str | None = Field(None, max_length=120)
    lead_time_days: int | None = Field(None, ge=0, le=180)
    notes: str | None = None
    is_active: bool | None = None


class SupplierOut(SupplierIn):
    model_config = {**BaseModel.model_config, "from_attributes": True}

    id: int


class POItemIn(BaseModel):
    variant_id: int
    qty_ordered: int = Field(ge=1, le=10_000)
    unit_cost: Decimal = Field(ge=0)


class POIn(BaseModel):
    supplier_id: int
    expected_at: datetime | None = None
    shipping_cost: Decimal = Field(0, ge=0, validate_default=True)
    other_costs: Decimal = Field(0, ge=0, validate_default=True)
    notes: str | None = None
    items: list[POItemIn] = Field(min_length=1, max_length=200)


class POUpdate(BaseModel):
    expected_at: datetime | None = None
    shipping_cost: Decimal | None = Field(None, ge=0)
    other_costs: Decimal | None = Field(None, ge=0)
    notes: str | None = None


class POItemOut(Schema):
    id: int
    variant_id: int
    qty_ordered: int
    qty_received: int
    unit_cost: Decimal


class POOut(Schema):
    id: int
    code: str
    supplier_id: int
    status: str
    expected_at: datetime | None
    shipping_cost: Decimal
    other_costs: Decimal
    amount_paid: Decimal
    notes: str | None
    created_at: datetime
    items: list[POItemOut]


class ReceiveLine(BaseModel):
    item_id: int
    qty_received: int = Field(ge=1, le=10_000)
    unit_cost: Decimal | None = Field(None, ge=0)


class ReceiveIn(BaseModel):
    """Receive quantities against PO items; cost_price on variants is updated to unit_cost."""

    lines: list[ReceiveLine]
    payment_amount: Decimal = Field(0, ge=0, validate_default=True)


class PaymentIn(BaseModel):
    amount: Decimal = Field(gt=0)


class StatusIn(BaseModel):
    to: Literal["ordered", "cancelled"]
