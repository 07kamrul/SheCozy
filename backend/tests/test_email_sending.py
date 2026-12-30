"""SMTP delivery: sender address, login and optional TLS."""

import pytest

from app.core.config import get_settings
from app.modules.notifications import providers
from app.modules.notifications.providers import send_email

SMTP_SETTINGS = {
    "email_provider": "smtp",
    "smtp_host": "smtp.example.com",
    "smtp_port": 587,
    "smtp_user": "user@example.com",
    "smtp_password": "app-password",
    "smtp_sender_email": "shop@example.com",
    "smtp_sender_name": "Shop",
    "smtp_use_tls": True,
}


@pytest.fixture
def smtp_calls(monkeypatch: pytest.MonkeyPatch) -> list[tuple]:
    calls: list[tuple] = []

    class FakeSmtp:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            calls.append(("connect", host, port))

        def __enter__(self) -> "FakeSmtp":
            return self

        def __exit__(self, *exc: object) -> None:
            return None

        def starttls(self) -> None:
            calls.append(("starttls",))

        def login(self, user: str, password: str) -> None:
            calls.append(("login", user, password))

        def send_message(self, msg) -> None:
            calls.append(("send", msg["From"], msg["To"]))

    monkeypatch.setattr(providers.smtplib, "SMTP", FakeSmtp)
    for name, value in SMTP_SETTINGS.items():
        monkeypatch.setattr(get_settings(), name, value)
    return calls


async def test_sends_over_tls_from_the_configured_sender(smtp_calls: list[tuple]) -> None:
    await send_email("customer@example.com", "Hello", "Body")
    assert smtp_calls == [
        ("connect", "smtp.example.com", 587),
        ("starttls",),
        ("login", "user@example.com", "app-password"),
        ("send", "Shop <shop@example.com>", "customer@example.com"),
    ]


async def test_tls_can_be_turned_off(smtp_calls: list[tuple], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "smtp_use_tls", False)
    await send_email("customer@example.com", "Hello", "Body")
    assert ("starttls",) not in smtp_calls and smtp_calls[-1][0] == "send"
