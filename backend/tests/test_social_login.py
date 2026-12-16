"""Social login (Google / Facebook): account linking, config gating and token verification."""

from collections.abc import AsyncIterator, Callable

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import Unauthorized
from app.main import app
from app.modules.auth import social
from app.modules.auth.social import SocialProfile, get_social_verifier
from app.modules.users.models import User, UserIdentity

URL = "/api/v1/auth/social"


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "google_client_id", "google-client")
    monkeypatch.setattr(settings, "facebook_app_id", "fb-app")
    monkeypatch.setattr(settings, "facebook_app_secret", "fb-secret")


def _use_verifier(profile: SocialProfile | Exception) -> None:
    async def _verify(provider: str, token: str) -> SocialProfile:
        if isinstance(profile, Exception):
            raise profile
        return profile

    app.dependency_overrides[get_social_verifier] = lambda: _verify


@pytest.fixture(autouse=True)
async def _reset_overrides() -> AsyncIterator[None]:
    yield
    app.dependency_overrides.pop(get_social_verifier, None)


def _profile(subject: str = "g-1", email: str | None = "jane@example.com") -> SocialProfile:
    return SocialProfile(provider="google", subject=subject, email=email, full_name="Jane Doe")


async def test_social_login_returns_503_when_provider_not_configured(client: AsyncClient) -> None:
    res = await client.post(URL, json={"provider": "google", "token": "t" * 20})

    assert res.status_code == 503
    assert res.json()["error"]["code"] == "SOCIAL_LOGIN_DISABLED"


async def test_social_login_creates_customer_with_otp_verify_shape(
    client: AsyncClient, db: AsyncSession, configured: None
) -> None:
    # Arrange
    _use_verifier(_profile())

    # Act
    res = await client.post(URL, json={"provider": "google", "token": "id-token-value"})

    # Assert
    assert res.status_code == 200
    data = res.json()["data"]
    assert set(data) == {"access_token", "refresh_token", "token_type", "expires_in", "user"}
    assert data["user"]["email"] == "jane@example.com"
    assert data["user"]["kind"] == "customer" and data["user"]["full_name"] == "Jane Doe"
    identity = (await db.execute(select(UserIdentity))).scalar_one()
    assert (identity.provider, identity.provider_user_id, identity.user_id) == (
        "google",
        "g-1",
        data["user"]["id"],
    )
    assert "sc_refresh" in res.cookies


async def test_social_login_links_existing_user_by_email(
    client: AsyncClient, db: AsyncSession, configured: None
) -> None:
    existing = User(kind="customer", full_name="Jane", email="jane@example.com", phone="+8801711111111")
    db.add(existing)
    await db.commit()
    _use_verifier(_profile())

    res = await client.post(URL, json={"provider": "google", "token": "id-token-value"})

    assert res.json()["data"]["user"]["id"] == existing.id
    assert len((await db.execute(select(User))).scalars().all()) == 1


async def test_social_login_finds_user_by_identity_even_if_email_changed(
    client: AsyncClient, db: AsyncSession, configured: None
) -> None:
    _use_verifier(_profile())
    first = (await client.post(URL, json={"provider": "google", "token": "id-token-value"})).json()["data"]
    _use_verifier(_profile(email="new-address@example.com"))

    second = (await client.post(URL, json={"provider": "google", "token": "id-token-value"})).json()["data"]

    assert second["user"]["id"] == first["user"]["id"]


async def test_social_login_without_email_still_creates_account(
    client: AsyncClient, db: AsyncSession, configured: None
) -> None:
    _use_verifier(SocialProfile(provider="facebook", subject="fb-9", email=None, full_name="No Mail"))

    res = await client.post(URL, json={"provider": "facebook", "token": "fb-access-token"})

    assert res.status_code == 200
    assert res.json()["data"]["user"]["email"] is None


async def test_social_login_rejects_blocked_account(
    client: AsyncClient, db: AsyncSession, configured: None
) -> None:
    db.add(User(kind="customer", email="jane@example.com", status="blocked"))
    await db.commit()
    _use_verifier(_profile())

    res = await client.post(URL, json={"provider": "google", "token": "id-token-value"})

    assert res.status_code == 401
    assert res.json()["error"]["code"] == "ACCOUNT_INACTIVE"


async def test_social_login_propagates_invalid_token(client: AsyncClient, configured: None) -> None:
    _use_verifier(Unauthorized("bad", code="SOCIAL_TOKEN_INVALID"))

    res = await client.post(URL, json={"provider": "google", "token": "id-token-value"})

    assert res.status_code == 401
    assert res.json()["error"]["code"] == "SOCIAL_TOKEN_INVALID"


@pytest.mark.parametrize(
    "body", [{"provider": "apple", "token": "x" * 20}, {"provider": "google", "token": ""}]
)
async def test_social_login_validates_body(client: AsyncClient, body: dict) -> None:
    assert (await client.post(URL, json=body)).status_code == 422


# ---------- real verifiers against mocked HTTP ----------
def _client(handler: Callable[[httpx.Request], httpx.Response]) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_google_verifier_accepts_valid_token(configured: None) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["id_token"] == "tok"
        return httpx.Response(
            200,
            json={
                "aud": "google-client",
                "sub": "123",
                "email": "a@b.com",
                "email_verified": "true",
                "name": "A B",
            },
        )

    async with _client(handler) as http:
        profile = await social.verify_google("tok", http)

    assert profile == SocialProfile(provider="google", subject="123", email="a@b.com", full_name="A B")


@pytest.mark.parametrize(
    "payload,status",
    [
        ({"aud": "other-client", "sub": "1", "email": "a@b.com", "email_verified": "true"}, 200),
        ({"aud": "google-client", "sub": "1", "email": "a@b.com", "email_verified": "false"}, 200),
        ({"error": "invalid_token"}, 400),
    ],
)
async def test_google_verifier_rejects_bad_tokens(configured: None, payload: dict, status: int) -> None:
    async with _client(lambda _: httpx.Response(status, json=payload)) as http:
        with pytest.raises(Unauthorized):
            await social.verify_google("tok", http)


async def test_facebook_verifier_checks_app_and_reads_profile(configured: None) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/debug_token":
            assert request.url.params["access_token"] == "fb-app|fb-secret"
            return httpx.Response(200, json={"data": {"is_valid": True, "app_id": "fb-app", "user_id": "77"}})
        return httpx.Response(200, json={"id": "77", "name": "F B", "email": "f@b.com"})

    async with _client(handler) as http:
        profile = await social.verify_facebook("user-token", http)

    assert profile == SocialProfile(provider="facebook", subject="77", email="f@b.com", full_name="F B")


async def test_facebook_verifier_rejects_token_for_other_app(configured: None) -> None:
    payload = {"data": {"is_valid": True, "app_id": "someone-else", "user_id": "77"}}

    async with _client(lambda _: httpx.Response(200, json=payload)) as http:
        with pytest.raises(Unauthorized):
            await social.verify_facebook("user-token", http)
