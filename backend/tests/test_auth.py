import pytest
from httpx import AsyncClient

from app.core.errors import AppError
from app.core.security import normalize_phone
from app.core.tasks import drain
from app.modules.notifications.providers import SENT_MESSAGES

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
    assert (await client.post("/api/v1/auth/register", json=body)).status_code == 201
    dup = await client.post("/api/v1/auth/register", json=body)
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
    await client.post("/api/v1/auth/register", json=body)
    res = await client.post("/api/v1/admin/auth/login", json={"identifier": PHONE, "password": "secret-pass"})
    assert res.status_code == 401


async def test_protected_route_requires_token(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/me/notifications")).status_code == 401
    data = await _otp_login(client)
    headers = {"Authorization": f"Bearer {data['access_token']}"}
    res = await client.get("/api/v1/me/notifications", headers=headers)
    assert res.status_code == 200
