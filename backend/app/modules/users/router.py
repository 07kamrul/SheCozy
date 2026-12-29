"""Customer profile, account deletion and address book."""

from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update

from app.core.deps import CurrentUser, DbSession
from app.core.errors import AppError, NotFound
from app.core.responses import ApiResponse, Schema, ok
from app.core.security import normalize_phone
from app.modules.auth.schemas import UserOut
from app.modules.auth.service import user_out
from app.modules.locations.models import Area
from app.modules.users.models import Address, RefreshToken

router = APIRouter(prefix="/me", tags=["account"])


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    email: EmailStr | None = None
    locale: Literal["en", "bn"] | None = None
    marketing_opt_in: bool | None = None


class AddressIn(BaseModel):
    label: str = Field("Home", max_length=30)
    recipient_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=10, max_length=16)
    area_id: int
    address_line: str = Field(min_length=5, max_length=255)
    landmark: str | None = Field(None, max_length=120)
    is_default: bool = False


class AddressOut(Schema):
    id: int
    label: str
    recipient_name: str
    phone: str
    area_id: int
    address_line: str
    landmark: str | None
    is_default: bool


@router.get("", response_model=ApiResponse[UserOut])
async def me(user: CurrentUser) -> dict:
    return ok(user_out(user))


@router.patch("", response_model=ApiResponse[UserOut])
async def update_me(body: ProfileUpdate, user: CurrentUser, db: DbSession) -> dict:
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    await db.commit()
    await db.refresh(user)
    return ok(user_out(user))


@router.delete("", response_model=ApiResponse[None])
async def delete_me(user: CurrentUser, db: DbSession) -> dict:
    """Anonymize personal data; order records are kept (without contact data) for accounting."""
    user.full_name, user.email, user.phone, user.password_hash = None, None, None, None
    user.status, user.marketing_opt_in = "deleted", False
    await db.execute(
        update(RefreshToken).where(RefreshToken.user_id == user.id).values(revoked_at=datetime.now(UTC))
    )
    for addr in (await db.execute(select(Address).where(Address.user_id == user.id))).scalars():
        await db.delete(addr)
    await db.commit()
    return ok()


async def _validated(db: DbSession, body: AddressIn) -> dict:
    if await db.get(Area, body.area_id) is None:
        raise AppError("Select a valid delivery area", code="INVALID_AREA")
    return {**body.model_dump(), "phone": normalize_phone(body.phone)}


async def _clear_default(db: DbSession, user_id: int) -> None:
    await db.execute(update(Address).where(Address.user_id == user_id).values(is_default=False))


async def _ensure_default(db: DbSession, user_id: int, avoid_id: int | None = None) -> None:
    """Keep exactly one default: if none is left, promote the oldest address, preferring not `avoid_id`."""
    await db.flush()
    rows = list((await db.execute(select(Address).where(Address.user_id == user_id)
                                  .order_by(Address.id == avoid_id, Address.id))).scalars())
    if rows and not any(a.is_default for a in rows):
        rows[0].is_default = True


@router.get("/addresses", response_model=ApiResponse[list[AddressOut]])
async def list_addresses(user: CurrentUser, db: DbSession) -> dict:
    rows = (await db.execute(select(Address).where(Address.user_id == user.id)
                             .order_by(Address.is_default.desc(), Address.id))).scalars()
    return ok([AddressOut.model_validate(a) for a in rows])


@router.post("/addresses", response_model=ApiResponse[AddressOut], status_code=201)
async def add_address(body: AddressIn, user: CurrentUser, db: DbSession) -> dict:
    data = await _validated(db, body)
    has_any = (await db.execute(select(Address.id).where(Address.user_id == user.id))).first()
    if data["is_default"] or not has_any:
        await _clear_default(db, user.id)
        data["is_default"] = True
    addr = Address(user_id=user.id, **data)
    db.add(addr)
    await db.commit()
    return ok(AddressOut.model_validate(addr))


@router.put("/addresses/{address_id}", response_model=ApiResponse[AddressOut])
async def update_address(address_id: int, body: AddressIn, user: CurrentUser, db: DbSession) -> dict:
    addr = await db.get(Address, address_id)
    if addr is None or addr.user_id != user.id:
        raise NotFound("Address not found")
    data = await _validated(db, body)
    if data["is_default"]:
        await _clear_default(db, user.id)
    for key, value in data.items():
        setattr(addr, key, value)
    await _ensure_default(db, user.id, avoid_id=addr.id)
    await db.commit()
    return ok(AddressOut.model_validate(addr))


@router.delete("/addresses/{address_id}", response_model=ApiResponse[None])
async def delete_address(address_id: int, user: CurrentUser, db: DbSession) -> dict:
    addr = await db.get(Address, address_id)
    if addr is None or addr.user_id != user.id:
        raise NotFound("Address not found")
    await db.delete(addr)
    await _ensure_default(db, user.id)
    await db.commit()
    return ok()
