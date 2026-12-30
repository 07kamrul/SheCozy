"""One-time cleanup of logins that a stranger may have set before registering required an SMS code."""

import re
from typing import Any, NamedTuple

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clear_old_logins import main, record_codes_required
from app.core.config import get_settings
from app.core.security import hash_password
from app.modules.auth.service import issue_tokens
from app.modules.notifications.providers import BulkSmsBd
from app.modules.users.models import AuditLog, RefreshToken, User, UserIdentity
from app.seed import seed_base_data
from tests.factories import register

API = "/api/v1"
PHONE = "01712345678"
OLD_PASSWORD = "set-before-the-update"
NEW_PASSWORD = "set-after-the-update"


class Logins(NamedTuple):
    has_password: bool
    links: int
    sessions: int


@pytest.fixture(autouse=True)
def sms_gateway(monkeypatch: pytest.MonkeyPatch) -> None:
    """A configured gateway, as on the live server. Nothing is really sent."""

    async def _send(self: BulkSmsBd, phone: str, message: str) -> None: ...

    monkeypatch.setattr(BulkSmsBd, "send", _send)
    monkeypatch.setattr(get_settings(), "sms_provider", "bulksmsbd")
    monkeypatch.setattr(get_settings(), "sms_api_key", "key")
    monkeypatch.setattr(get_settings(), "sms_sender_id", "SheCozy")


async def _old_account(
    db: AsyncSession, *, has_password: bool = True, has_link: bool = False, **fields: Any
) -> User:
    """A signed-in customer as the old version left them: only an SMS login confirmed the number."""
    values = {"kind": "customer", "phone": f"+88{PHONE}", **fields}
    user = User(password_hash=hash_password(OLD_PASSWORD) if has_password else None, **values)
    db.add(user)
    await db.flush()
    if has_link:
        db.add(UserIdentity(user_id=user.id, provider="google", provider_user_id=f"g-{user.id}"))
    await issue_tokens(db, user, None)
    return user


async def _update(db: AsyncSession) -> None:
    """The new version starts for the first time."""
    await record_codes_required(db)
    await db.commit()


async def _logins(db: AsyncSession, user: User) -> Logins:
    await db.refresh(user)
    links = select(func.count()).where(UserIdentity.user_id == user.id)
    sessions = select(func.count()).where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
    return Logins(
        has_password=user.password_hash is not None,
        links=(await db.execute(links)).scalar_one(),
        sessions=(await db.execute(sessions)).scalar_one(),
    )


async def _login(client: AsyncClient, password: str) -> Response:
    return await client.post(f"{API}/auth/login", json={"identifier": PHONE, "password": password})


async def _code(client: AsyncClient, purpose: str) -> str:
    res = await client.post(f"{API}/auth/otp/request", json={"phone": PHONE, "purpose": purpose})
    return res.json()["data"]["debug_code"]


# --- Who is cleared ---
async def test_the_owner_of_a_number_gets_the_account_and_the_stranger_is_locked_out(
    client: AsyncClient, db: AsyncSession
) -> None:
    # A stranger registered the number and linked Google. The owner then signed in by SMS, before the update.
    account = await _old_account(db, has_link=True, is_phone_verified=True)
    stranger = await issue_tokens(db, account, "stranger")
    await _update(db)

    await main(apply=True)

    assert (await _login(client, OLD_PASSWORD)).status_code == 401
    refresh = await client.post(f"{API}/auth/refresh", json={"refresh_token": stranger.refresh_token})
    assert refresh.status_code == 401
    assert await _logins(db, account) == Logins(has_password=False, links=0, sessions=0)
    owner = await client.post(
        f"{API}/auth/otp/verify", json={"phone": PHONE, "code": await _code(client, "login")}
    )
    assert owner.status_code == 200, owner.text
    assert owner.json()["data"]["user"]["id"] == account.id


async def test_an_unconfirmed_number_with_a_google_link_loses_only_the_password(db: AsyncSession) -> None:
    """The password may be a stranger's, but the link is proven and may be the only way back in."""
    account = await _old_account(db, has_link=True, is_phone_verified=False)
    await _update(db)

    await main(apply=True)

    assert await _logins(db, account) == Logins(has_password=False, links=1, sessions=0)


async def test_unconfirmed_numbers_are_cleared_completely_on_request(db: AsyncSession) -> None:
    password_only = await _old_account(db, is_phone_verified=False)
    linked = await _old_account(db, phone="+8801812345678", has_link=True, is_phone_verified=False)
    await _update(db)

    await main(apply=True, include_unconfirmed=True)

    nothing = Logins(has_password=False, links=0, sessions=0)
    assert await _logins(db, password_only) == nothing
    assert await _logins(db, linked) == nothing


# --- Who is left alone ---
async def test_an_unconfirmed_number_with_only_a_password_is_left_alone(db: AsyncSession) -> None:
    """The first SMS login clears it anyway, and a mistyped number could never get back in."""
    account = await _old_account(db, is_phone_verified=False)
    await _update(db)

    await main(apply=True)

    assert await _logins(db, account) == Logins(has_password=True, links=0, sessions=1)


@pytest.mark.parametrize("include_unconfirmed", [False, True])
@pytest.mark.parametrize(
    "account",
    [
        pytest.param({"phone": None, "has_password": False, "has_link": True}, id="no-phone-number"),
        pytest.param({"has_password": False, "is_phone_verified": True}, id="signs-in-by-sms-only"),
        pytest.param({"kind": "staff", "is_phone_verified": True}, id="staff"),
        pytest.param({"kind": "staff", "is_phone_verified": False}, id="staff-unconfirmed"),
    ],
)
async def test_other_accounts_are_never_touched(
    db: AsyncSession, account: dict[str, Any], include_unconfirmed: bool
) -> None:
    user = await _old_account(db, **account)
    before = await _logins(db, user)
    await _update(db)

    await main(apply=True, include_unconfirmed=include_unconfirmed)

    assert await _logins(db, user) == before


async def test_customers_who_registered_after_the_update_are_left_alone(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _update(db)
    await register(client, {"phone": PHONE, "full_name": "Rina", "password": NEW_PASSWORD})

    await main(apply=True, include_unconfirmed=True)

    assert (await _login(client, NEW_PASSWORD)).status_code == 200


async def test_a_second_run_keeps_passwords_set_since_the_first(
    client: AsyncClient, db: AsyncSession
) -> None:
    await _old_account(db, is_phone_verified=True)
    await _update(db)
    await main(apply=True)
    body = {"phone": PHONE, "code": await _code(client, "reset"), "new_password": NEW_PASSWORD}
    assert (await client.post(f"{API}/auth/password/reset", json=body)).status_code == 200

    await main(apply=True, include_unconfirmed=True)

    assert (await _login(client, NEW_PASSWORD)).status_code == 200


# --- Running it safely ---
async def test_without_apply_it_only_shows_the_numbers(
    db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    confirmed = await _old_account(db, has_link=True, is_phone_verified=True)
    await _old_account(db, phone="+8801812345678", has_link=True, is_phone_verified=False)
    for phone in ("+8801912345678", "+8801612345678"):
        await _old_account(db, phone=phone, is_phone_verified=False)
    for email in ("a@example.com", "b@example.com", "c@example.com"):
        await _old_account(db, phone=None, email=email, has_password=False, has_link=True)
    await _old_account(db, phone=None, has_password=False, has_link=True, status="deleted")
    await _update(db)

    await main()

    output = capsys.readouterr().out
    counts = [int(n) for n in re.findall(r"^ +(\d+)  ", output, re.MULTILINE)]
    assert counts == [1, 1, 2, 3], output
    assert "Nothing was changed" in output
    assert await _logins(db, confirmed) == Logins(has_password=True, links=1, sessions=1)


@pytest.mark.parametrize("missing", ["sms_provider", "sms_api_key", "sms_sender_id"])
async def test_it_refuses_while_customers_could_not_get_a_code(
    db: AsyncSession, monkeypatch: pytest.MonkeyPatch, missing: str
) -> None:
    monkeypatch.setattr(get_settings(), missing, "console" if missing == "sms_provider" else None)
    account = await _old_account(db, is_phone_verified=True)
    await _update(db)

    with pytest.raises(SystemExit, match="SMS"):
        await main(apply=True)

    assert await _logins(db, account) == Logins(has_password=True, links=0, sessions=1)


async def test_it_refuses_when_the_time_of_the_update_is_unknown(db: AsyncSession) -> None:
    account = await _old_account(db, is_phone_verified=True)

    with pytest.raises(SystemExit, match="app.seed --base-only"):
        await main(apply=True)

    assert await _logins(db, account) == Logins(has_password=True, links=0, sessions=1)


async def test_the_audit_log_shows_what_was_cleared(db: AsyncSession) -> None:
    await _old_account(db, is_phone_verified=True)
    await _old_account(db, phone="+8801812345678", has_link=True, is_phone_verified=False)
    await _update(db)

    await main(apply=True)

    entry = (await db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(1))).scalar_one()
    assert (entry.actor_id, entry.action, entry.entity_type) == (None, "clear_old_logins", "users")
    assert entry.after is not None and sorted(entry.after.values()) == [1, 1]


async def test_seeding_records_the_time_of_the_update_only_once(db: AsyncSession) -> None:
    for _ in range(2):
        await seed_base_data(db)
        await db.commit()

    entries = (await db.execute(select(AuditLog.action))).scalars().all()

    assert entries == ["phone_codes_required"]
