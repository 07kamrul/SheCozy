from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.deps import CurrentUser, DbSession, OptionalUser, require_permissions
from app.core.responses import ApiResponse, PageMeta, PageParams, Schema, ok
from app.modules.notifications import service
from app.modules.notifications.broadcast import BroadcastIn, BroadcastOut, send_broadcast
from app.modules.notifications.models import Notification
from app.modules.users.models import User

router = APIRouter(prefix="/me", tags=["notifications"])
admin_router = APIRouter(prefix="/admin/notifications", tags=["admin-notifications"])


class NotificationOut(Schema):
    id: int
    type: str
    title: str
    title_bn: str | None = None
    body: str
    body_bn: str | None = None
    data: dict
    read_at: datetime | None
    created_at: datetime


class NotificationsMeta(PageMeta):
    unread: int = 0


class NotificationsResponse(ApiResponse[list[NotificationOut]]):
    meta: NotificationsMeta | None = None


class DeviceIn(BaseModel):
    token: str = Field(min_length=10, max_length=300)
    platform: Literal["android", "ios", "web"]
    locale: Literal["en", "bn"] = "en"


def _out(notification: Notification) -> NotificationOut:
    title_bn, body_bn = service.in_bangla(notification)
    return NotificationOut.model_validate(notification).model_copy(
        update={"title_bn": title_bn, "body_bn": body_bn}
    )


@router.get("/notifications", response_model=NotificationsResponse)
async def list_notifications(user: CurrentUser, db: DbSession, params: PageParams = Depends()) -> dict:
    rows, total, unread = await service.list_notifications(db, user.id, params.offset, params.limit)
    meta = NotificationsMeta(
        page=params.page, limit=params.limit, total=total, unread=unread, facets={"unread": unread}
    )
    return ok([_out(r) for r in rows], meta)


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


@admin_router.post("/broadcast", response_model=ApiResponse[BroadcastOut])
async def broadcast(
    body: BroadcastIn, db: DbSession, user: User = Depends(require_permissions("notifications.send"))
) -> dict:
    return ok(await send_broadcast(db, body, user.id))
