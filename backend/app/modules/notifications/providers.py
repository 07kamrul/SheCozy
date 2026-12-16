"""Delivery channels. Console providers log instead of sending (local/test)."""

import smtplib
from email.message import EmailMessage
from typing import Protocol

import httpx
import structlog
from anyio import to_thread

from app.core.config import get_settings
from app.core.errors import ProviderError
from app.core.security import mask_phone

log = structlog.get_logger()
SENT_MESSAGES: list[dict[str, str]] = []  # console outbox, inspected by tests


class SmsProvider(Protocol):
    async def send(self, phone: str, message: str) -> None: ...


class ConsoleSms:
    async def send(self, phone: str, message: str) -> None:
        SENT_MESSAGES.append({"channel": "sms", "to": phone, "body": message})
        log.info("sms_console", to=mask_phone(phone), length=len(message))


class BulkSmsBd:
    """BulkSMSBD-style HTTP gateway (most BD gateways share this shape)."""

    URL = "http://bulksmsbd.net/api/smsapi"

    async def send(self, phone: str, message: str) -> None:
        s = get_settings()
        params = {
            "api_key": s.sms_api_key,
            "type": "text",
            "number": phone.removeprefix("+"),
            "senderid": s.sms_sender_id,
            "message": message,
        }
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(self.URL, params=params)
        if resp.status_code != 200 or '"response_code":202' not in resp.text.replace(" ", ""):
            raise ProviderError("SMS gateway rejected the message", details={"status": resp.status_code})


async def send_email(to: str, subject: str, body: str) -> None:
    s = get_settings()
    if s.email_provider == "console":
        SENT_MESSAGES.append({"channel": "email", "to": to, "body": body})
        log.info("email_console", subject=subject)
        return

    def _send() -> None:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = s.email_from, to, subject
        msg.set_content(body)
        with smtplib.SMTP(s.smtp_host or "localhost", s.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            if s.smtp_user:
                smtp.login(s.smtp_user, s.smtp_password or "")
            smtp.send_message(msg)

    await to_thread.run_sync(_send)


class PushProvider(Protocol):
    async def send(self, token: str, title: str, body: str, data: dict[str, str]) -> None: ...


class ConsolePush:
    """Logs push notifications; swap for an FCM provider once credentials exist."""

    async def send(self, token: str, title: str, body: str, data: dict[str, str]) -> None:
        if get_settings().env == "test":  # the outbox is a test-only inspection aid; never grow it in prod
            SENT_MESSAGES.append({"channel": "push", "to": token, "body": body})
        log.info("push_console", title=title, length=len(body))


def push_provider() -> PushProvider:
    return ConsolePush()


def sms_provider() -> SmsProvider:
    return BulkSmsBd() if get_settings().sms_provider == "bulksmsbd" else ConsoleSms()
