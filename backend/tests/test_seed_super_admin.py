"""Super admin creation from ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD."""

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.modules.staff.service import seed_roles
from app.modules.users.models import Role, User
from app.seed import LEGACY_ADMIN_EMAIL, LEGACY_ADMIN_PASSWORD, LEGACY_ADMIN_PHONE, seed_super_admin

EMAIL = "owner@example.com"
PASSWORD = "first-password"


@pytest.fixture
def bootstrap(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "admin_bootstrap_email", EMAIL)
    monkeypatch.setattr(get_settings(), "admin_bootstrap_password", PASSWORD)


async def _users(db: AsyncSession) -> list[User]:
    return list((await db.execute(select(User))).scalars())


async def test_bootstrap_admin_can_log_in_with_email(
    bootstrap: None, db: AsyncSession, client: AsyncClient
) -> None:
    await seed_roles(db)
    await seed_super_admin(db)
    await db.commit()

    res = await client.post("/api/v1/admin/auth/login", json={"identifier": EMAIL, "password": PASSWORD})

    assert res.status_code == 200, res.text
    users = await _users(db)
    assert [u.email for u in users] == [EMAIL]
    assert [r.name for r in users[0].roles] == ["super_admin"]


async def test_restart_keeps_a_changed_password(bootstrap: None, db: AsyncSession) -> None:
    await seed_roles(db)
    await seed_super_admin(db)
    (admin,) = await _users(db)
    admin.password_hash = hash_password("changed-later")
    await db.commit()

    await seed_super_admin(db)

    (admin,) = await _users(db)
    assert verify_password("changed-later", admin.password_hash)


async def test_customer_with_the_bootstrap_email_is_not_promoted(bootstrap: None, db: AsyncSession) -> None:
    await seed_roles(db)
    db.add(User(email=EMAIL, kind="customer"))
    await db.commit()

    await seed_super_admin(db)

    (user,) = await _users(db)
    assert user.kind == "customer" and user.roles == []


@pytest.fixture
def no_bootstrap(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "admin_bootstrap_email", None)
    monkeypatch.setattr(get_settings(), "admin_bootstrap_password", None)


async def _add_legacy_admin(db: AsyncSession, password: str, phone: str = LEGACY_ADMIN_PHONE) -> None:
    """The account older versions created when no bootstrap login was configured."""
    await seed_roles(db)
    role = (await db.execute(select(Role).where(Role.name == "super_admin"))).scalar_one()
    password_hash = hash_password(password)
    db.add(
        User(kind="staff", phone=phone, email=LEGACY_ADMIN_EMAIL, password_hash=password_hash, roles=[role])
    )
    await db.commit()


async def _legacy_status(db: AsyncSession) -> str:
    return (await db.execute(select(User.status).where(User.email == LEGACY_ADMIN_EMAIL))).scalar_one()


async def _log_in(client: AsyncClient, email: str, password: str) -> Response:
    res = await client.post("/api/v1/admin/auth/login", json={"identifier": email, "password": password})
    client.cookies.clear()
    return res


async def test_no_admin_is_created_without_bootstrap_settings(
    no_bootstrap: None, db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    await seed_roles(db)
    await seed_super_admin(db)

    assert await _users(db) == []
    assert "ADMIN_BOOTSTRAP_EMAIL" in capsys.readouterr().out


async def test_legacy_admin_with_the_published_password_is_blocked_once_replaced(
    bootstrap: None, db: AsyncSession
) -> None:
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)

    await seed_super_admin(db)

    assert await _legacy_status(db) == "blocked"


async def test_legacy_admin_with_a_changed_password_is_left_alone(bootstrap: None, db: AsyncSession) -> None:
    await _add_legacy_admin(db, "changed-by-owner")

    await seed_super_admin(db)

    assert await _legacy_status(db) == "active"


async def test_legacy_admin_is_kept_but_reported_when_there_is_no_replacement(
    no_bootstrap: None, db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)

    await seed_super_admin(db)

    assert await _legacy_status(db) == "active"
    assert "published default password" in capsys.readouterr().out


async def test_legacy_admin_is_kept_when_the_bootstrap_email_belongs_to_a_customer(
    bootstrap: None, db: AsyncSession
) -> None:
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)
    db.add(User(email=EMAIL, kind="customer"))
    await db.commit()

    await seed_super_admin(db)

    assert await _legacy_status(db) == "active"


async def test_legacy_admin_is_found_by_email_after_its_phone_was_changed(
    bootstrap: None, db: AsyncSession
) -> None:
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD, phone="+8801712345678")

    await seed_super_admin(db)

    assert await _legacy_status(db) == "blocked"


async def test_legacy_admin_with_the_bootstrap_email_is_replaced(
    bootstrap: None, db: AsyncSession, client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "admin_bootstrap_email", LEGACY_ADMIN_EMAIL)
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)
    intruder = (await _log_in(client, LEGACY_ADMIN_EMAIL, LEGACY_ADMIN_PASSWORD)).json()["data"]
    headers = {"Authorization": f"Bearer {intruder['access_token']}"}
    assert (await client.get("/api/v1/admin/auth/me", headers=headers)).status_code == 200

    for _restart in range(2):
        await seed_super_admin(db)
        await db.commit()

    assert (await client.get("/api/v1/admin/auth/me", headers=headers)).status_code == 401
    assert (await _log_in(client, LEGACY_ADMIN_EMAIL, PASSWORD)).status_code == 200
    assert (await _log_in(client, LEGACY_ADMIN_EMAIL, LEGACY_ADMIN_PASSWORD)).status_code == 401
    refresh = await client.post("/api/v1/auth/refresh", json={"refresh_token": intruder["refresh_token"]})
    assert refresh.status_code == 401


async def test_legacy_admin_is_kept_when_the_bootstrap_account_is_blocked(
    bootstrap: None, db: AsyncSession, capsys: pytest.CaptureFixture[str]
) -> None:
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)
    db.add(User(email=EMAIL, kind="staff", status="blocked", password_hash=hash_password(PASSWORD)))
    await db.commit()

    await seed_super_admin(db)

    assert await _legacy_status(db) == "active"
    assert "is not an active super admin" in capsys.readouterr().out


async def test_the_published_password_is_refused_as_the_bootstrap_password(
    bootstrap: None, db: AsyncSession, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(get_settings(), "admin_bootstrap_password", LEGACY_ADMIN_PASSWORD)
    await _add_legacy_admin(db, LEGACY_ADMIN_PASSWORD)

    await seed_super_admin(db)

    assert [u.email for u in await _users(db)] == [LEGACY_ADMIN_EMAIL]
    assert await _legacy_status(db) == "active"
    assert "ADMIN_BOOTSTRAP_PASSWORD is the published default" in capsys.readouterr().out
