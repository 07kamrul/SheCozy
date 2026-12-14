from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.deps import CurrentUser, DbSession, OptionalUser
from app.core.responses import ApiResponse, PageParams, Schema, ok, paged
from app.modules.notifications import service

router = APIRouter(prefix="/me", tags=["notifications"])


class NotificationOut(Schema):
    id: int
    type: str
    title: str
    body: str
    data: dict
    read_at: datetime | None
    created_at: datetime


class DeviceIn(BaseModel):
    token: str = Field(min_length=10, max_length=300)
    platform: Literal["android", "ios", "web"]
    locale: Literal["en", "bn"] = "en"


@router.get("/notifications", response_model=ApiResponse[list[NotificationOut]])
async def list_notifications(user: CurrentUser, db: DbSession, params: PageParams = Depends()) -> dict:
    rows, total, unread = await service.list_notifications(db, user.id, params.offset, params.limit)
    return paged([NotificationOut.model_validate(r) for r in rows], params, total, {"unread": unread})


@router.post("/notifications/{notification_id}/read", response_model=ApiResponse[None])
async def mark_read(notification_id: int, user: CurrentUser, db: DbSession) -> dict:
    await service.mark_read(db, user.id, notification_id)
    return ok()


@router.post("/notifications/read-all", response_model=ApiResponse[None])
async def mark_all_read(user: CurrentUser, db: DbSession) -> dict:
    await service.mark_read(db, user.id, None)
    return ok()


@router.post("/devices", response_model=ApiResponse[None])
async def register_device(body: DeviceIn, user: OptionalUser, db: DbSession) -> dict:
    await service.register_device(db, user.id if user else None, body.token, body.platform, body.locale)
    return ok()
