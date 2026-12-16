"""Admin broadcast: batch in-app notifications + push to registered devices for a customer segment."""

from typing import Literal, Self
from urllib.parse import urlsplit

import structlog
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import exists, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.core.tasks import enqueue, task
from app.modules.notifications.models import DeviceToken, Notification
from app.modules.notifications.providers import push_provider
from app.modules.orders.models import Order
from app.modules.users.models import User

log = structlog.get_logger()

MAX_TARGET_USER_IDS = 1000
INSERT_BATCH_SIZE = 500
PUSH_CHUNK_SIZE = 500
BROADCAST_TYPE = "broadcast"

Audience = Literal["all", "customers_with_orders", "user_ids"]
Channel = Literal["in_app", "push"]


def _is_relative_path(value: str) -> bool:
    return value.startswith("/") and not value.startswith("//") and "\\" not in value


def _is_site_https_url(value: str) -> bool:
    """https URL whose host is the storefront host (or its www. variant)."""
    if not value.startswith("https://") or "\\" in value:
        return False
    host = (urlsplit(value).hostname or "").lower()
    site_host = (urlsplit(get_settings().site_url).hostname or "").lower().removeprefix("www.")
    return bool(site_host) and host in {site_host, f"www.{site_host}"}


class BroadcastIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=500)
    link_url: str | None = Field(None, max_length=500)
    audience: Audience
    user_ids: list[int] | None = Field(None, min_length=1, max_length=MAX_TARGET_USER_IDS)
    channels: list[Channel] = Field(min_length=1, max_length=2)

    @field_validator("link_url")
    @classmethod
    def _safe_link(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if any(c.isspace() for c in value) or not (_is_relative_path(value) or _is_site_https_url(value)):
            raise ValueError(
                "link_url must be a relative path starting with '/' or an https URL on this site"
            )
        return value

    @model_validator(mode="after")
    def _user_ids_match_audience(self) -> Self:
        if (self.audience == "user_ids") != (self.user_ids is not None):
            raise ValueError("user_ids is required when audience is 'user_ids' and not allowed otherwise")
        return self


class BroadcastOut(BaseModel):
    recipients: int


async def _target_user_ids(db: AsyncSession, body: BroadcastIn) -> list[int]:
    stmt = select(User.id).where(User.kind == "customer", User.status == "active")
    if body.audience == "customers_with_orders":
        stmt = stmt.where(exists(select(1).where(Order.user_id == User.id)))
    elif body.audience == "user_ids":
        stmt = stmt.where(User.id.in_(body.user_ids or []))
    return list((await db.execute(stmt.order_by(User.id))).scalars())


async def _insert_in_app(db: AsyncSession, user_ids: list[int], body: BroadcastIn) -> None:
    data = {"link_url": body.link_url} if body.link_url else {}
    rows = [
        {"user_id": uid, "type": BROADCAST_TYPE, "title": body.title, "body": body.body, "data": data}
        for uid in user_ids
    ]
    for start in range(0, len(rows), INSERT_BATCH_SIZE):
        await db.execute(insert(Notification), rows[start : start + INSERT_BATCH_SIZE])


def _enqueue_push_chunks(user_ids: list[int], body: BroadcastIn) -> None:
    for start in range(0, len(user_ids), PUSH_CHUNK_SIZE):
        enqueue(
            "notifications.send_push",
            user_ids=user_ids[start : start + PUSH_CHUNK_SIZE],
            title=body.title,
            body=body.body,
            data={"link_url": body.link_url or ""},
        )


async def send_broadcast(db: AsyncSession, body: BroadcastIn, actor_id: int) -> BroadcastOut:
    user_ids = await _target_user_ids(db, body)
    if user_ids and "in_app" in body.channels:
        await _insert_in_app(db, user_ids, body)
    record_audit(
        db,
        actor_id,
        "notifications.broadcast",
        "notifications",
        None,
        after={
            "title": body.title,
            "audience": body.audience,
            "channels": list(body.channels),
            "recipients": len(user_ids),
        },
    )
    await db.commit()
    if user_ids and "push" in body.channels:
        _enqueue_push_chunks(user_ids, body)
    return BroadcastOut(recipients=len(user_ids))


@task("notifications.send_push")
async def send_push(user_ids: list[int], title: str, body: str, data: dict[str, str]) -> None:
    async with SessionFactory() as db:
        tokens = list(
            (await db.execute(select(DeviceToken.token).where(DeviceToken.user_id.in_(user_ids)))).scalars()
        )
    provider = push_provider()
    for token in tokens:
        try:
            await provider.send(token, title, body, data)
        except Exception:  # one bad token must not stop the rest of the broadcast
            log.exception("push_failed")
