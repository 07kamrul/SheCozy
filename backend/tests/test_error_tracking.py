"""Sentry: the API starts with it switched on, and no customer data is sent along with an error."""

import json
from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from httpx import ASGITransport, AsyncClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.main import create_app
from app.modules.users.models import User

FAKE_DSN = "http://public@127.0.0.1:9/1"
PHONE = "01712345678"
OTP = "918273"


class Outbox(Transport):
    """Keeps what would be sent."""

    sent: list[Any] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        Outbox.sent.extend(item.payload.json for item in envelope.items if item.payload.json)


@pytest.fixture
def sentry_is_on(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    start = sentry_sdk.init
    monkeypatch.setattr(get_settings(), "sentry_dsn", FAKE_DSN)
    monkeypatch.setattr(sentry_sdk, "init", lambda **options: start(**options, transport=Outbox))
    monkeypatch.setattr(Outbox, "sent", [])
    yield
    start()  # without a DSN nothing is sent any more


def test_api_starts_with_error_tracking(sentry_is_on: None) -> None:
    app = create_app()

    assert app.title == get_settings().app_name
    assert sentry_sdk.get_client().options["dsn"] == FAKE_DSN


async def test_an_error_is_reported_without_customer_data(sentry_is_on: None) -> None:
    app = create_app()

    @app.post("/broken")
    async def broken(body: dict[str, str]) -> None:
        typed_phone = body["phone"]
        raise RuntimeError("broken on purpose" if typed_phone else "")

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        await client.post(
            f"/broken?phone={PHONE}",
            json={"phone": PHONE, "code": OTP},
            headers={"Cookie": f"last_phone={PHONE}", "X-Customer": PHONE},
        )
    sentry_sdk.flush()

    sent = json.dumps(Outbox.sent)
    assert "broken on purpose" in sent
    assert PHONE not in sent
    assert OTP not in sent


@pytest.mark.parametrize("problem", ["the value is refused", "the value exists already"])
async def test_a_database_error_is_reported_without_customer_data(
    sentry_is_on: None, db: AsyncSession, problem: str
) -> None:
    create_app()
    statement = select(User).where(text("id = CAST(:phone AS date)::text::bigint"))
    if problem == "the value exists already":
        await db.execute(text("CREATE TEMP TABLE callers (phone text UNIQUE)"))
        await db.execute(text("INSERT INTO callers VALUES (:phone)"), {"phone": PHONE})
        statement = text("INSERT INTO callers VALUES (:phone)")

    try:
        await db.execute(statement, {"phone": PHONE})
    except Exception as exc:
        assert PHONE in str(exc.__cause__)  # so the test would notice a leak
        sentry_sdk.capture_exception(exc)
    sentry_sdk.flush()

    sent = json.dumps(Outbox.sent)
    assert "psycopg" in sent
    assert PHONE not in sent


async def test_a_broken_answer_is_reported_without_customer_data(sentry_is_on: None) -> None:
    app = create_app()

    @app.get("/broken-answer")
    async def broken_answer() -> dict[str, int]:
        return {"phone": f"tel {PHONE}"}  # type: ignore[dict-item]

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        await client.get("/broken-answer")
    sentry_sdk.flush()

    sent = json.dumps(Outbox.sent)
    assert "ResponseValidationError" in sent
    assert PHONE not in sent
