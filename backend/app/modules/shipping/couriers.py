"""Courier adapters. Item descriptions sent to couriers are always neutral ("Apparel")."""

from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

import httpx

from app.core.config import get_settings
from app.core.errors import AppError, ProviderError

NEUTRAL_ITEM_DESCRIPTION = "Apparel"

# courier status → (shipment status, order status or None)
STEADFAST_STATUS_MAP: dict[str, tuple[str, str | None]] = {
    "pending": ("booked", None),
    "in_review": ("booked", None),
    "hold": ("in_transit", None),
    "picked": ("in_transit", "shipped"),
    "in_transit": ("in_transit", "shipped"),
    "delivered_approval_pending": ("in_transit", "shipped"),
    "partial_delivered_approval_pending": ("in_transit", "shipped"),
    "cancelled_approval_pending": ("in_transit", "shipped"),
    "delivered": ("delivered", "delivered"),
    "partial_delivered": ("partial_delivered", "delivered"),
    "cancelled": ("returned", "delivery_failed"),
    "unknown": ("in_transit", None),
}


@dataclass(frozen=True)
class Consignment:
    consignment_id: str
    tracking_code: str | None
    status: str
    delivery_charge: Decimal


@dataclass(frozen=True)
class ParcelRequest:
    invoice: str
    recipient_name: str
    recipient_phone: str
    recipient_address: str
    cod_amount: Decimal
    note: str | None
    zone_code: str


class Courier(Protocol):
    name: str

    async def create(self, parcel: ParcelRequest) -> Consignment: ...


class ManualCourier:
    """Hand-delivered or booked outside the system; staff enter the tracking code."""

    name = "manual"

    async def create(self, parcel: ParcelRequest) -> Consignment:
        return Consignment(
            consignment_id=f"M-{parcel.invoice}",
            tracking_code=None,
            status="booked",
            delivery_charge=Decimal("0"),
        )


class FakeSteadfast:
    name = "steadfast"

    async def create(self, parcel: ParcelRequest) -> Consignment:
        charge = Decimal("60") if parcel.zone_code == "inside_dhaka" else Decimal("110")
        return Consignment(
            consignment_id=f"SF{parcel.invoice}",
            tracking_code=f"TRK{parcel.invoice}",
            status="booked",
            delivery_charge=charge,
        )


class Steadfast:
    name = "steadfast"

    async def create(self, parcel: ParcelRequest) -> Consignment:
        s = get_settings()
        payload = {
            "invoice": parcel.invoice,
            "recipient_name": parcel.recipient_name,
            "recipient_phone": parcel.recipient_phone.removeprefix("+88"),
            "recipient_address": parcel.recipient_address[:250],
            "cod_amount": float(parcel.cod_amount),
            "note": (parcel.note or "")[:200],
            "item_description": NEUTRAL_ITEM_DESCRIPTION,
        }
        headers = {"Api-Key": s.steadfast_api_key or "", "Secret-Key": s.steadfast_secret_key or ""}
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(f"{s.steadfast_base_url}/create_order", json=payload, headers=headers)
        data = resp.json()
        cons = data.get("consignment") or {}
        if data.get("status") != 200 or not cons.get("consignment_id"):
            raise ProviderError(
                "Courier booking failed. Please retry or book manually.",
                details={"courier_status": data.get("status")},
            )
        return Consignment(
            consignment_id=str(cons["consignment_id"]),
            tracking_code=cons.get("tracking_code"),
            status="booked",
            delivery_charge=Decimal(str(cons.get("delivery_charge", 0) or 0)),
        )


def courier_for(name: str) -> Courier:
    s = get_settings()
    if name == "manual":
        return ManualCourier()
    if name == "steadfast":
        if s.steadfast_api_key and s.steadfast_secret_key:
            return Steadfast()
        if s.env in ("local", "test"):
            return FakeSteadfast()
        raise AppError("Steadfast is not configured", code="COURIER_NOT_CONFIGURED")
    raise AppError(f"Courier '{name}' is not supported yet", code="COURIER_UNSUPPORTED")
