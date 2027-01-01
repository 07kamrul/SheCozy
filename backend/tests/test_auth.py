import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import normalize_phone
from app.core.tasks import drain
from app.modules.notifications.providers import SENT_MESSAGES
from tests.factories import make_staff, register

PHONE = "01712345678"


async def _otp_login(client: AsyncClient, phone: str = PHONE) -> dict:
    res = await client.post("/api/v1/auth/otp/request", json={"phone": phone})
    code = res.json()["data"]["debug_code"]
    res = await client.post(
        "/api/v1/auth/otp/verify", json={"phone": phone, "code": code, "full_name": "Nusrat"}
    )
    assert res.status_code == 200, res.text
    return res.json()["data"]


def test_normalize_phone_accepts_local_and_international_formats() -> None:
    assert normalize_phone("01712345678") == "+8801712345678"
    assert normalize_phone("+880 1712-345678") == "+8801712345678"
    with pytest.raises(AppError):
        normalize_phone("0123")


async def test_otp_login_creates_customer_and_sends_neutral_sms(client: AsyncClient) -> None:
    data = await _otp_login(client)
    await drain()
    assert data["user"]["phone"] == "+8801712345678"
    assert data["user"]["kind"] == "customer"
    assert any("verification code" in m["body"] for m in SENT_MESSAGES)


async def test_wrong_otp_is_rejected_and_locks_after_max_attempts(client: AsyncClient) -> None:
    await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    for _ in range(5):
        res = await client.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": "000000"})
        assert res.json()["error"]["code"] in ("OTP_INVALID", "OTP_LOCKED")
    res = await client.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": "000000"})
    assert res.json()["error"]["code"] in ("OTP_LOCKED", "OTP_EXPIRED")


async def test_otp_request_is_rate_limited_per_phone(client: AsyncClient) -> None:
    for _ in range(3):
        assert (await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})).status_code == 200
    res = await client.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert res.status_code == 429


async def test_register_login_and_duplicate_rejected(client: AsyncClient) -> None:
    body = {"full_name": "Rina", "phone": PHONE, "email": "rina@example.com", "password": "secret-pass"}
    assert (await register(client, body)).status_code == 201
    dup = await register(client, body)
    assert dup.status_code == 409
    ok = await client.post(
        "/api/v1/auth/login", json={"identifier": "rina@example.com", "password": "secret-pass"}
    )
    assert ok.status_code == 200
    bad = await client.post("/api/v1/auth/login", json={"identifier": PHONE, "password": "wrong-pass"})
    assert bad.status_code == 401


async def test_refresh_rotates_and_reuse_revokes_family(client: AsyncClient) -> None:
    data = await _otp_login(client)
    first = data["refresh_token"]
    rotated = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})
    assert rotated.status_code == 200
    second = rotated.json()["data"]["refresh_token"]
    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})
    assert reuse.json()["error"]["code"] == "REFRESH_REUSED"
    after = await client.post("/api/v1/auth/refresh", json={"refresh_token": second})
    assert after.status_code == 401


async def test_customer_cannot_use_staff_login(client: AsyncClient) -> None:
    body = {"full_name": "Rina", "phone": PHONE, "password": "secret-pass"}
    await register(client, body)
    res = await client.post("/api/v1/admin/auth/login", json={"identifier": PHONE, "password": "secret-pass"})
    assert res.status_code == 401


async def test_protected_route_requires_token(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/me/notifications")).status_code == 401
    data = await _otp_login(client)
    headers = {"Authorization": f"Bearer {data['access_token']}"}
    res = await client.get("/api/v1/me/notifications", headers=headers)
    assert res.status_code == 200


STAFF_COOKIE = "sc_staff_refresh"
SHOP_COOKIE = "sc_refresh"


async def _shop_and_staff_login(client: AsyncClient, db: AsyncSession) -> None:
    """One browser, signed in to the shop and to the admin on the same address."""
    staff = await make_staff(db)
    await _otp_login(client)
    res = await client.post(
        "/api/v1/admin/auth/login", json={"identifier": staff.email, "password": "staff-pass-123"}
    )
    assert res.status_code == 200, res.text


async def test_shop_and_staff_sessions_live_side_by_side(client: AsyncClient, db: AsyncSession) -> None:
    await _shop_and_staff_login(client, db)

    staff = await client.post("/api/v1/admin/auth/refresh")
    shopper = await client.post("/api/v1/auth/refresh")

    assert staff.json()["data"]["user"]["kind"] == "staff"
    assert shopper.json()["data"]["user"]["kind"] == "customer"


async def test_staff_cookie_is_only_sent_to_the_staff_login(client: AsyncClient, db: AsyncSession) -> None:
    await _shop_and_staff_login(client, db)

    paths = {cookie.name: cookie.path for cookie in client.cookies.jar}

    assert paths == {SHOP_COOKIE: "/api/v1/", STAFF_COOKIE: "/api/v1/admin/auth/"}


async def test_staff_logout_keeps_the_shopper_signed_in(client: AsyncClient, db: AsyncSession) -> None:
    await _shop_and_staff_login(client, db)
    token = client.cookies.get(STAFF_COOKIE)

    assert (await client.post("/api/v1/admin/auth/logout")).status_code == 200

    assert client.cookies.get(STAFF_COOKIE) is None
    reused = await client.post("/api/v1/admin/auth/refresh", json={"refresh_token": token})
    assert reused.status_code == 401
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200


async def test_staff_refresh_refuses_a_shopper_and_leaves_their_session_alone(client: AsyncClient) -> None:
    token = (await _otp_login(client))["refresh_token"]

    refused = await client.post("/api/v1/admin/auth/refresh", json={"refresh_token": token})

    assert refused.status_code == 401
    assert STAFF_COOKIE not in refused.cookies
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200


async def test_staff_refresh_needs_a_token(client: AsyncClient) -> None:
    res = await client.post("/api/v1/admin/auth/refresh")

    assert res.status_code == 401
    assert res.json()["error"]["code"] == "REFRESH_MISSING"
