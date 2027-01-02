"""Delivery fee calculation by shipping zone."""

import math
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.modules.locations.models import OTHER_AREA, Area, District, Division, ShippingZone

BASE_WEIGHT_GRAMS = 1000
ZERO = Decimal("0")


@dataclass(frozen=True)
class AreaInfo:
    area: Area
    zone: ShippingZone
    address_suffix: str
    address_suffix_bn: str


async def resolve_area(db: AsyncSession, area_id: int) -> AreaInfo:
    area = await db.get(Area, area_id)
    if area is None:
        raise AppError("Select a valid delivery area", code="INVALID_AREA")
    zone = await db.get(ShippingZone, area.shipping_zone_id)
    district = await db.get(District, area.district_id)
    division = await db.get(Division, district.division_id) if district else None
    if zone is None or district is None or division is None:
        raise AppError("Delivery is not available for this area", code="AREA_NOT_SERVICED")
    # "Other area" would tell the courier nothing. The typed address has the exact place.
    places = [place for place in (area, district, division) if place.name_en != OTHER_AREA]
    return AreaInfo(
        area=area,
        zone=zone,
        address_suffix=", ".join(place.name_en for place in places),
        address_suffix_bn=", ".join(place.name_bn for place in places),
    )


def delivery_fee(
    zone: ShippingZone, merchandise_total: Decimal, weight_grams: int, free_shipping: bool
) -> Decimal:
    """Base zone fee + per-kg surcharge above 1 kg; waived above the zone threshold or by coupon."""
    if free_shipping:
        return ZERO
    if zone.free_shipping_threshold is not None and merchandise_total >= zone.free_shipping_threshold:
        return ZERO
    extra_kg = max(math.ceil((weight_grams - BASE_WEIGHT_GRAMS) / 1000), 0)
    return zone.base_fee + zone.per_kg_extra * extra_kg
