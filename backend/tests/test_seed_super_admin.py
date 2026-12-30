"""Super admin creation from ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.modules.staff.service import seed_roles
from app.modules.users.models import User
from app.seed import SUPER_ADMIN_PHONE, seed_super_admin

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


async def test_default_admin_without_bootstrap_settings(
    db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "admin_bootstrap_email", None)
    monkeypatch.setattr(get_settings(), "admin_bootstrap_password", None)
    await seed_roles(db)
    await seed_super_admin(db)
    assert [u.phone for u in await _users(db)] == [SUPER_ADMIN_PHONE]
