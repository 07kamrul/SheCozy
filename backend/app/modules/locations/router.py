"""Bangladesh address hierarchy for checkout pickers + shipping zone admin."""

from decimal import Decimal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.cache import cache
from app.core.crud import crud_router
from app.core.deps import DbSession
from app.core.responses import ApiResponse, Schema, ok
from app.modules.locations.models import OTHER_AREA, Area, District, Division, ShippingZone

router = APIRouter(prefix="/locations", tags=["locations"])
LOCATION_TTL = 3600


class PlaceOut(Schema):
    id: int
    name_en: str
    name_bn: str


class AreaOut(PlaceOut):
    shipping_zone_id: int


class ZoneOut(Schema):
    id: int
    code: str
    name: str
    base_fee: Decimal
    per_kg_extra: Decimal
    free_shipping_threshold: Decimal | None
    est_days_min: int
    est_days_max: int


class ZoneIn(BaseModel):
    code: str = Field(max_length=30, pattern=r"^[a-z_]+$")
    name: str = Field(max_length=60)
    base_fee: Decimal = Field(ge=0)
    per_kg_extra: Decimal = Field(Decimal("0"), ge=0)
    free_shipping_threshold: Decimal | None = Field(None, ge=0)
    est_days_min: int = Field(1, ge=0)
    est_days_max: int = Field(3, ge=0)


class ZoneUpdate(BaseModel):
    name: str | None = None
    base_fee: Decimal | None = Field(None, ge=0)
    per_kg_extra: Decimal | None = Field(None, ge=0)
    free_shipping_threshold: Decimal | None = Field(None, ge=0)
    est_days_min: int | None = None
    est_days_max: int | None = None


async def _cached(key: str, loader) -> list[dict]:  # type: ignore[no-untyped-def]
    hit = await cache.get(key)
    if hit is not None:
        return hit
    data = await loader()
    await cache.set(key, data, LOCATION_TTL)
    return data


@router.get("/divisions", response_model=ApiResponse[list[PlaceOut]])
async def divisions(db: DbSession) -> dict:
    async def load() -> list[dict]:
        rows = (await db.execute(select(Division).order_by(Division.name_en))).scalars()
        return [PlaceOut.model_validate(r).model_dump() for r in rows]

    return ok(await _cached("loc:div", load))


@router.get("/districts", response_model=ApiResponse[list[PlaceOut]])
async def districts(db: DbSession, division: int = Query(...)) -> dict:
    async def load() -> list[dict]:
        rows = (await db.execute(select(District).where(District.division_id == division)
                                 .order_by(District.name_en))).scalars()
        return [PlaceOut.model_validate(r).model_dump() for r in rows]

    return ok(await _cached(f"loc:dist:{division}", load))


@router.get("/areas", response_model=ApiResponse[list[AreaOut]])
async def areas(db: DbSession, district: int = Query(...)) -> dict:
    async def load() -> list[dict]:
        rows = (
            await db.execute(
                select(Area)
                .where(Area.district_id == district)
                .order_by(Area.name_en == OTHER_AREA, Area.name_en)
            )
        ).scalars()
        return [AreaOut.model_validate(r).model_dump() for r in rows]

    return ok(await _cached(f"loc:area:{district}", load))


@router.get("/shipping-zones", response_model=ApiResponse[list[ZoneOut]])
async def zones(db: DbSession) -> dict:
    rows = (await db.execute(select(ShippingZone).order_by(ShippingZone.base_fee))).scalars()
    return ok([ZoneOut.model_validate(z) for z in rows])


zone_admin_router = crud_router(
    model=ShippingZone,
    create_schema=ZoneIn,
    update_schema=ZoneUpdate,
    out_schema=ZoneOut,
    prefix="/admin/shipping-zones",
    tag="admin-shipping-zones",
    read_perm="settings.read",
    write_perm="settings.write",
)
