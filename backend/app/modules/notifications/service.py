"""Notification templates and dispatch. All customer-facing text is product-neutral (privacy)."""

from datetime import UTC, datetime
from typing import Any

import structlog
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionFactory
from app.core.security import mask_phone
from app.core.tasks import task
from app.modules.content.store_profile import store_name
from app.modules.notifications.models import (
    DeviceToken,
    Notification,
    NotificationTemplate,
    OutboundMessage,
)
from app.modules.notifications.providers import send_email, sms_provider

log = structlog.get_logger()

# {store} is the name from Settings > Store profile.
DEFAULT_SMS: dict[str, str] = {
    "otp": "Your {store} verification code is {code}. Valid for 5 minutes. Do not share it.",
    "order_placed": "{store}: Order {code} received. Total Tk {total}. We will call you to confirm.",
    "order_confirmed": "{store}: Order {code} is confirmed and being prepared.",
    "order_shipped": "{store}: Order {code} has been shipped. Track: {track_url}",
    "order_delivered": "{store}: Order {code} delivered. Thank you! Rate your order: {review_url}",
    "order_cancelled": "{store}: Order {code} has been cancelled. Questions? Call our hotline.",
    "back_in_stock": "{store}: An item you wanted is back in stock: {url}",
    "return_update": "{store}: Your request {code} is now {status}.",
}

DEFAULT_INAPP: dict[str, tuple[str, str]] = {
    "order_placed": ("Order received", "Order {code} has been placed successfully."),
    "order_confirmed": ("Order confirmed", "Order {code} is confirmed."),
    "order_shipped": ("Order shipped", "Order {code} is on the way."),
    "order_delivered": ("Order delivered", "Order {code} was delivered. Tell us how you liked it!"),
    "order_cancelled": ("Order cancelled", "Order {code} was cancelled."),
    "return_update": ("Return/exchange update", "Request {code} is now {status}."),
}

# The same for those who read Bangla, put together when a notification is read.
INAPP_BN: dict[str, tuple[str, str]] = {
    "order_placed": ("অর্ডার পেয়েছি", "আপনার অর্ডার {code} নেওয়া হয়েছে।"),
    "order_confirmed": ("অর্ডার নিশ্চিত হয়েছে", "আপনার অর্ডার {code} নিশ্চিত করা হয়েছে।"),
    "order_shipped": ("অর্ডার পাঠানো হয়েছে", "আপনার অর্ডার {code} ডেলিভারির পথে আছে।"),
    "order_delivered": (
        "অর্ডার ডেলিভারি হয়েছে",
        "আপনার অর্ডার {code} ডেলিভারি হয়েছে। কেমন লাগল, আমাদের জানান!",
    ),
    "order_cancelled": ("অর্ডার বাতিল হয়েছে", "আপনার অর্ডার {code} বাতিল করা হয়েছে।"),
}
RETURN_UPDATE_BN = "রিটার্ন বা এক্সচেঞ্জের খবর"
RETURN_UPDATES_BN: dict[str, str] = {  # by the new status of the request
    "approved": "আপনার অনুরোধ {code} অনুমোদন করা হয়েছে।",
    "rejected": "আপনার অনুরোধ {code} গ্রহণ করা হয়নি।",
    "received": "আপনার অনুরোধ {code}-এর পণ্য আমরা হাতে পেয়েছি।",
    "refunded": "আপনার অনুরোধ {code}-এর টাকা ফেরত দেওয়া হয়েছে।",
    "completed": "আপনার অনুরোধ {code} সম্পন্ন হয়েছে।",
}


class _SafeDict(dict[str, Any]):
    def __missing__(self, key: str) -> str:
        return ""


def render(text: str, context: dict[str, Any]) -> str:
    return text.format_map(_SafeDict(context))


def in_bangla(notification: Notification) -> tuple[str | None, str | None]:
    """The title and the text in Bangla. None for the messages that staff write themselves."""
    words = notification.data or {}
    if notification.type == "return_update" and words.get("status") in RETURN_UPDATES_BN:
        return RETURN_UPDATE_BN, render(RETURN_UPDATES_BN[words["status"]], words)
    title, body = INAPP_BN.get(notification.type, (None, None))
    return title, body and render(body, words)


async def _template_body(db: AsyncSession, code: str, channel: str, locale: str) -> str | None:
    row = (
        await db.execute(
            select(NotificationTemplate.body).where(
                NotificationTemplate.code == code,
                NotificationTemplate.channel == channel,
                NotificationTemplate.locale == locale,
            )
        )
    ).scalar_one_or_none()
    return row


@task("notifications.send_sms")
async def send_sms(phone: str, template: str, context: dict[str, Any], locale: str = "en") -> None:
    async with SessionFactory() as db:
        body = await _template_body(db, template, "sms", locale) or DEFAULT_SMS.get(template)
        if body is None:
            log.warning("sms_template_missing", template=template)
            return
        status, error = "sent", None
        try:
            message = render(body, {"store": await store_name(db), **context})
            await sms_provider().send(phone, message)
        except Exception as exc:  # recorded, not raised: notifications never break business flows
            status, error = "failed", str(exc)[:500]
            log.exception("sms_failed", template=template)
        if template != "otp":
            db.add(OutboundMessage(channel="sms", recipient_masked=mask_phone(phone),
                                   template_code=template, status=status, error=error))
            await db.commit()


@task("notifications.send_email")
async def send_email_task(to: str, subject: str, body: str) -> None:
    await send_email(to, subject, body)


@task("notifications.notify_user")
async def notify_user(user_id: int, template: str, context: dict[str, Any]) -> None:
    title_tpl, body_tpl = DEFAULT_INAPP.get(template, ("{store}", ""))
    async with SessionFactory() as db:
        words = {"store": await store_name(db), **context}
        db.add(Notification(user_id=user_id, type=template, title=render(title_tpl, words),
                            body=render(body_tpl, words), data={k: str(v) for k, v in context.items()}))
        await db.commit()


async def list_notifications(
    db: AsyncSession, user_id: int, offset: int, limit: int
) -> tuple[list, int, int]:
    base = select(Notification).where(Notification.user_id == user_id)
    total = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    unread = (
        await db.execute(
            select(func.count()).where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
    ).scalar_one()
    rows = (
        await db.execute(base.order_by(Notification.id.desc()).offset(offset).limit(limit))
    ).scalars().all()
    return list(rows), total, unread


async def mark_read(db: AsyncSession, user_id: int, notification_id: int | None) -> None:
    stmt = update(Notification).where(Notification.user_id == user_id, Notification.read_at.is_(None))
    if notification_id is not None:
        stmt = stmt.where(Notification.id == notification_id)
    await db.execute(stmt.values(read_at=datetime.now(UTC)))
    await db.commit()


async def register_device(
    db: AsyncSession, user_id: int | None, token: str, platform: str, locale: str
) -> None:
    existing = (await db.execute(select(DeviceToken).where(DeviceToken.token == token))).scalar_one_or_none()
    if existing:
        existing.user_id, existing.platform, existing.locale = user_id, platform, locale
        existing.last_seen_at = datetime.now(UTC)
    else:
        db.add(DeviceToken(user_id=user_id, token=token, platform=platform, locale=locale))
    await db.commit()


def notify_order_event(order: Any, event: str, extra: dict[str, Any] | None = None) -> None:
    """Fan out an order lifecycle event to SMS (+ in-app for registered users)."""
    from app.core.config import get_settings
    from app.core.tasks import enqueue

    s = get_settings()
    context = {
        "code": order.code,
        "total": f"{order.grand_total:,.0f}",
        "track_url": f"{s.storefront_url}/track-order?code={order.code}",
        "review_url": f"{s.storefront_url}/account/orders/{order.code}",
        **(extra or {}),
    }
    enqueue("notifications.send_sms", phone=order.phone, template=event, context=context)
    if order.user_id:
        enqueue("notifications.notify_user", user_id=order.user_id, template=event, context=context)
