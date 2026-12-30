"""Abuse resistance of the auth endpoints: guessing limits, account pre-hijacking and spoofed client IPs."""

import asyncio
from collections.abc import AsyncIterator, Callable
from typing import Any

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.core.cache import MemoryCache
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import client_ip
from app.core.security import decode_access_token, hash_password, normalize_phone
from app.main import app
from app.modules.auth import service
from app.modules.auth.social import SocialProfile, get_social_verifier
from app.modules.users.models import User, UserIdentity

API = "/api/v1"
PHONE = "01712345678"
E164 = "+8801712345678"
ATTACKER_PASSWORD = "attacker-pass"


async def _code(client: AsyncClient, purpose: str, phone: str = PHONE) -> str:
    res = await client.post(f"{API}/auth/otp/request", json={"phone": phone, "purpose": purpose})
    assert res.status_code == 200, res.text
    return res.json()["data"]["debug_code"]


def _bearer(tokens: dict[str, Any]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


# --- Password guessing ---
async def test_login_limit_counts_every_spelling_of_a_phone_together(client: AsyncClient) -> None:
    spellings = [f"{PHONE[:i]}-{PHONE[i:]}" for i in range(1, 11)]

    for spelling in spellings:
        res = await client.post(f"{API}/auth/login", json={"identifier": spelling, "password": "wrong"})
        assert res.status_code == 401
    blocked = await client.post(f"{API}/auth/login", json={"identifier": f"+88{PHONE}", "password": "wrong"})

    assert blocked.status_code == 429


@pytest.mark.parametrize("raw", ["017123456৭৮", "0171234567\uff18"])
def test_phone_numbers_in_other_digits_are_rejected(raw: str) -> None:
    """They would count as a different number in every per-phone limit."""
    with pytest.raises(AppError) as err:
        normalize_phone(raw)

    assert err.value.code == "INVALID_PHONE"


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/auth/login", {"identifier": "{n}@example.com", "password": "wrong"}),
        ("/admin/auth/login", {"identifier": "{n}@example.com", "password": "wrong"}),
        ("/auth/otp/verify", {"phone": "0171{n:07d}", "code": "000000"}),
        ("/auth/otp/checkout-verify", {"phone": "0171{n:07d}", "code": "000000"}),
        ("/auth/password/reset", {"phone": "0171{n:07d}", "code": "000000", "new_password": "new-pass-1"}),
        (
            "/auth/register",
            {"phone": "0171{n:07d}", "code": "000000", "full_name": "Rina", "password": "new-pass-1"},
        ),
    ],
)
async def test_guessing_across_many_accounts_is_limited_per_ip(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, path: str, body: dict[str, str]
) -> None:
    monkeypatch.setattr(get_settings(), "env", "local")  # IP limits are switched off in "test"
    statuses = [
        (await client.post(API + path, json={k: v.format(n=n) for k, v in body.items()})).status_code
        for n in range(101)
    ]

    assert 429 not in statuses[:100]
    assert statuses[100] == 429


# --- One-time codes ---
class _SlowCache(MemoryCache):
    """Yields between read and write like Redis does, so concurrent requests interleave."""

    async def get(self, key: str) -> Any | None:
        value = await super().get(key)
        await asyncio.sleep(0.01)
        return value


@pytest.fixture
def slow_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "cache", _SlowCache())


async def test_parallel_code_guesses_cannot_exceed_the_attempt_limit(slow_cache: None) -> None:
    _, real = await service.request_otp(PHONE, "reset")
    wrong = [f"{n:06d}" for n in range(51) if f"{n:06d}" != real][:50]

    async def guess(code: str) -> str:
        with pytest.raises(AppError) as err:
            await service._consume_otp(E164, code, "reset")
        return err.value.code

    results = await asyncio.gather(*(guess(code) for code in wrong))

    assert results.count("OTP_INVALID") == get_settings().otp_max_attempts


async def test_a_new_code_works_after_the_previous_one_was_locked(client: AsyncClient) -> None:
    await _code(client, "login")
    for _ in range(6):
        await client.post(f"{API}/auth/otp/verify", json={"phone": PHONE, "code": "000000"})

    fresh = await _code(client, "login")
    res = await client.post(f"{API}/auth/otp/verify", json={"phone": PHONE, "code": fresh})

    assert res.status_code == 200, res.text


# --- Registering someone else's phone or email ---
REGISTER = {"full_name": "Rina", "phone": PHONE, "password": "secret-pass"}


async def test_register_without_a_code_is_rejected(client: AsyncClient, db: AsyncSession) -> None:
    res = await client.post(f"{API}/auth/register", json=REGISTER)

    assert res.status_code == 422
    assert (await db.execute(select(User))).first() is None


async def test_register_with_a_wrong_code_is_rejected(client: AsyncClient, db: AsyncSession) -> None:
    real = await _code(client, "register")
    wrong = "111111" if real != "111111" else "222222"

    res = await client.post(f"{API}/auth/register", json={**REGISTER, "code": wrong})

    assert res.json()["error"]["code"] == "OTP_INVALID"
    assert (await db.execute(select(User))).first() is None


async def test_register_with_the_sms_code_creates_a_verified_account(client: AsyncClient) -> None:
    code = await _code(client, "register")

    res = await client.post(f"{API}/auth/register", json={**REGISTER, "code": code})

    assert res.status_code == 201, res.text
    assert res.json()["data"]["user"]["is_phone_verified"] is True


async def test_a_taken_email_does_not_use_up_the_registration_code(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add(User(kind="customer", phone="+8801811111111", email="taken@example.com"))
    await db.commit()
    body = {**REGISTER, "code": await _code(client, "register")}

    taken = await client.post(f"{API}/auth/register", json={**body, "email": "taken@example.com"})
    retry = await client.post(f"{API}/auth/register", json={**body, "email": "rina@example.com"})

    assert taken.json()["error"]["code"] == "ACCOUNT_EXISTS"
    assert retry.status_code == 201, retry.text


async def test_a_registration_code_works_only_once(client: AsyncClient) -> None:
    body = {**REGISTER, "code": await _code(client, "register")}
    assert (await client.post(f"{API}/auth/register", json=body)).status_code == 201

    again = await client.post(f"{API}/auth/register", json=body)

    assert again.json()["error"]["code"] == "OTP_EXPIRED"


@pytest.fixture
async def squatted(client: AsyncClient, db: AsyncSession) -> dict[str, Any]:
    """An account made on the victim's phone before codes were required; the attacker is still signed in."""
    password_hash = hash_password(ATTACKER_PASSWORD)
    user = User(kind="customer", full_name="Squatter", phone=E164, password_hash=password_hash)
    db.add(user)
    await db.flush()
    db.add(
        UserIdentity(user_id=user.id, provider="google", provider_user_id="attacker", email="a@example.com")
    )
    await db.commit()
    res = await client.post(f"{API}/auth/login", json={"identifier": PHONE, "password": ATTACKER_PASSWORD})
    client.cookies.clear()
    return res.json()["data"]


async def _owner_logs_in(client: AsyncClient) -> dict[str, Any]:
    code = await _code(client, "login")
    res = await client.post(f"{API}/auth/otp/verify", json={"phone": PHONE, "code": code})
    client.cookies.clear()
    return res.json()["data"]


async def _owner_resets_password(client: AsyncClient) -> dict[str, Any]:
    body = {"phone": PHONE, "code": await _code(client, "reset"), "new_password": "owner-pass-1"}
    assert (await client.post(f"{API}/auth/password/reset", json=body)).status_code == 200
    res = await client.post(f"{API}/auth/login", json={"identifier": PHONE, "password": "owner-pass-1"})
    client.cookies.clear()
    return res.json()["data"]


@pytest.mark.parametrize("take_over", [_owner_logs_in, _owner_resets_password])
async def test_first_proof_of_phone_ownership_locks_out_whoever_registered_it(
    client: AsyncClient, db: AsyncSession, squatted: dict[str, Any], take_over: Callable[..., Any]
) -> None:
    owner = await take_over(client)

    login = await client.post(f"{API}/auth/login", json={"identifier": PHONE, "password": ATTACKER_PASSWORD})
    refresh = await client.post(f"{API}/auth/refresh", json={"refresh_token": squatted["refresh_token"]})
    assert login.status_code == 401
    assert refresh.status_code == 401
    assert (await client.get(f"{API}/me", headers=_bearer(squatted))).status_code == 401
    assert (await db.execute(select(UserIdentity))).first() is None
    assert (await client.get(f"{API}/me", headers=_bearer(owner))).status_code == 200


def _as_issued_before_this_release(access_token: str) -> str:
    """The same token without the claim that says whether the phone was proven."""
    claims = decode_access_token(access_token)
    del claims["phv"]
    return jwt.encode(claims, get_settings().jwt_secret, algorithm=get_settings().jwt_algorithm)


async def test_older_tokens_also_stop_working_when_the_owner_proves_the_phone(
    client: AsyncClient, squatted: dict[str, Any]
) -> None:
    older = {"access_token": _as_issued_before_this_release(squatted["access_token"])}
    assert (await client.get(f"{API}/me", headers=_bearer(older))).status_code == 200

    await _owner_logs_in(client)

    assert (await client.get(f"{API}/me", headers=_bearer(older))).status_code == 401


async def test_staff_keep_their_password_when_they_first_log_in_by_code(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add(User(kind="staff", phone=E164, password_hash=hash_password("staff-pass-1")))
    await db.commit()

    await _owner_logs_in(client)

    res = await client.post(f"{API}/admin/auth/login", json={"identifier": PHONE, "password": "staff-pass-1"})
    assert res.status_code == 200


async def test_later_code_logins_keep_the_password_and_other_sessions(client: AsyncClient) -> None:
    body = {**REGISTER, "code": await _code(client, "register")}
    first = (await client.post(f"{API}/auth/register", json=body)).json()["data"]

    await _owner_logs_in(client)

    login = await client.post(
        f"{API}/auth/login", json={"identifier": PHONE, "password": REGISTER["password"]}
    )
    assert login.status_code == 200
    assert (await client.get(f"{API}/me", headers=_bearer(first))).status_code == 200


@pytest.fixture
async def google(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[None]:
    monkeypatch.setattr(get_settings(), "google_client_id", "google-client")
    monkeypatch.setattr(get_settings(), "facebook_app_id", "fb-app")
    monkeypatch.setattr(get_settings(), "facebook_app_secret", "fb-secret")

    async def _verify(provider: str, token: str) -> SocialProfile:
        return SocialProfile(
            provider=provider, subject=f"{provider}-1", email="jane@example.com", full_name="Jane"
        )

    app.dependency_overrides[get_social_verifier] = lambda: _verify
    yield
    app.dependency_overrides.pop(get_social_verifier, None)


async def test_social_login_does_not_join_an_account_whose_email_was_never_proven(
    client: AsyncClient, db: AsyncSession, google: None
) -> None:
    db.add(User(kind="customer", email="jane@example.com", phone=E164, is_phone_verified=True))
    await db.commit()

    res = await client.post(f"{API}/auth/social", json={"provider": "google", "token": "id-token-value"})

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SOCIAL_EMAIL_IN_USE"
    assert (await db.execute(select(UserIdentity))).first() is None


async def test_second_provider_links_when_the_first_one_proved_the_same_email(
    client: AsyncClient, google: None
) -> None:
    ids = []
    for provider in ("google", "facebook"):
        body = {"provider": provider, "token": "id-token-value"}
        res = await client.post(f"{API}/auth/social", json=body)
        ids.append(res.json()["data"]["user"]["id"])

    assert ids[0] == ids[1]


# --- Client IP ---
def _request(peer: str, forwarded: str | None) -> Request:
    headers = [(b"x-forwarded-for", forwarded.encode())] if forwarded is not None else []
    return Request({"type": "http", "client": (peer, 1234), "headers": headers})


@pytest.mark.parametrize(
    ("peer", "forwarded", "expected"),
    [
        ("203.0.113.9", None, "203.0.113.9"),
        ("203.0.113.9", "1.1.1.1", "203.0.113.9"),  # direct caller: the header is its own claim
        ("172.18.0.5", "203.0.113.9", "203.0.113.9"),
        ("172.18.0.5", "1.1.1.1, 203.0.113.9", "203.0.113.9"),  # the caller prepended a fake address
        ("172.18.0.5", "1.1.1.1, 203.0.113.9, 10.0.0.2", "203.0.113.9"),
        ("172.18.0.5", "10.0.0.7, 10.0.0.2", "10.0.0.7"),
        ("172.18.0.5", "203.0.113.9, garbage", "172.18.0.5"),
        ("172.18.0.5", "", "172.18.0.5"),
        ("::ffff:172.18.0.5", "2001:4860::1", "2001:4860::1"),
    ],
)
def test_client_ip_ignores_addresses_the_caller_can_forge(
    peer: str, forwarded: str | None, expected: str
) -> None:
    assert client_ip(_request(peer, forwarded)) == expected


def test_client_ip_skips_configured_public_proxies(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "trusted_proxies", "198.51.100.0/24")

    assert client_ip(_request("172.18.0.5", "203.0.113.9, 198.51.100.7")) == "203.0.113.9"
