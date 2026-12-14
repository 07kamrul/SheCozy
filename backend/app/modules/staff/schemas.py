"""Schemas for staff users, roles/permissions, customers, blocklist and audit logs."""

from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.errors import AppError
from app.core.responses import Schema
from app.core.security import normalize_phone
from app.modules.users.permissions import PERMISSIONS

ROLE_NAME_PATTERN = r"^[a-z][a-z0-9_]{1,49}$"
StaffStatus = Literal["active", "blocked"]
_KNOWN = frozenset(PERMISSIONS)


def _validate_codes(codes: list[str] | None) -> list[str] | None:
    if codes is None:
        return None
    unknown = sorted(set(codes) - _KNOWN)
    if unknown:
        raise ValueError(f"Unknown permission codes: {', '.join(unknown)}")
    return sorted(set(codes))


# --- Roles ---
class RoleRef(BaseModel):
    id: int
    name: str


class RoleOut(BaseModel):
    id: int
    name: str
    description: str | None
    permissions: list[str]
    is_protected: bool = False


class RoleCreate(BaseModel):
    name: str = Field(pattern=ROLE_NAME_PATTERN)
    description: str | None = Field(None, max_length=255)
    permissions: list[str] = Field(default_factory=list, max_length=len(PERMISSIONS))

    _codes = field_validator("permissions")(_validate_codes)


class RoleUpdate(BaseModel):
    name: str | None = Field(None, pattern=ROLE_NAME_PATTERN)
    description: str | None = Field(None, max_length=255)
    permissions: list[str] | None = Field(None, max_length=len(PERMISSIONS))

    _codes = field_validator("permissions")(_validate_codes)


# --- Staff users ---
class StaffOut(BaseModel):
    id: int
    email: str | None
    full_name: str | None
    status: str
    roles: list[RoleRef]
    permissions: list[str]
    last_login_at: datetime | None
    created_at: datetime | None


class StaffCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    role_ids: list[int] = Field(default_factory=list, max_length=20)
    status: StaffStatus = "active"


class StaffUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    password: str | None = Field(None, min_length=8, max_length=128)
    role_ids: list[int] | None = Field(None, max_length=20)
    status: StaffStatus | None = None


# --- Customers ---
class OrderSummary(Schema):
    id: int
    code: str
    status: str
    payment_method: str
    payment_status: str
    grand_total: Decimal
    created_at: datetime | None


class CustomerOut(BaseModel):
    id: int
    full_name: str | None
    phone: str | None
    email: str | None
    status: str
    created_at: datetime | None
    orders_count: int = 0
    total_spent: Decimal = Decimal("0")
    last_order_at: datetime | None = None
    delivered_count: int = 0
    refused_count: int = 0


class CustomerDetail(CustomerOut):
    locale: str
    marketing_opt_in: bool
    is_phone_verified: bool
    last_login_at: datetime | None
    recent_orders: list[OrderSummary] = Field(default_factory=list)


class CustomerStatusIn(BaseModel):
    status: StaffStatus
    note: str | None = Field(None, max_length=500)


# --- Blocklist ---
def _phone(value: str) -> str:
    try:
        return normalize_phone(value)
    except AppError as exc:
        raise ValueError(exc.message) from exc


class BlocklistOut(Schema):
    id: int
    phone: str
    reason: str
    created_by: int | None
    created_at: datetime | None


class BlocklistCreate(BaseModel):
    phone: str = Field(min_length=10, max_length=16)
    reason: str = Field(min_length=3, max_length=255)

    _normalize = field_validator("phone")(_phone)


class BlocklistUpdate(BaseModel):
    reason: str = Field(min_length=3, max_length=255)


# --- Audit ---
class AuditLogOut(Schema):
    id: int
    actor_id: int | None
    action: str
    entity_type: str
    entity_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None
    note: str | None
    created_at: datetime | None
