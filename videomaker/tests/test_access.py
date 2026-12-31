"""Only staff may use the service: login, lock-out, own-computer rule and cross-site protection."""

from __future__ import annotations

import asyncio
import hmac
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.helpers import OTHER_COMPUTER, STAFF_PASSWORD, THIS_COMPUTER, client_for, login, settings_for

GENERATE = "/api/v1/reels/generate"
PROTECTED = [
    "/",
    "/static/app.js",
    "/api/v1/status",
    "/api/v1/model/cases",
    "/api/v1/reels/unknown/video",
    "/docs",
    "/openapi.json",
    "/no-such-page",
]


def with_password(tmp_path: Path, **overrides: Any):
    return settings_for(tmp_path, vm_staff_password=STAFF_PASSWORD, **overrides)


def test_health_needs_no_login_and_reveals_nothing(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path), address=OTHER_COMPUTER)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("path", PROTECTED)
def test_everything_else_asks_for_the_staff_login(tmp_path: Path, path: str) -> None:
    client = client_for(with_password(tmp_path))

    response = client.get(path)

    assert response.status_code == 401
    assert response.headers["www-authenticate"].startswith("Basic ")


def test_an_upload_without_login_is_refused_before_its_body_is_read(tmp_path: Path) -> None:
    app = create_app(settings_override=with_password(tmp_path))
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        raise AssertionError("the body was read before the login was checked")

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http",
        "path": GENERATE, "raw_path": GENERATE.encode(), "query_string": b"", "root_path": "",
        "headers": [(b"host", b"localhost"), (b"content-type", b"multipart/form-data; boundary=x")],
        "client": (THIS_COMPUTER, 50000), "server": ("localhost", 80),
    }  # fmt: skip
    asyncio.run(app(scope, receive, send))

    assert sent[0]["status"] == 401


@pytest.mark.parametrize(
    "headers",
    [
        login("wrong-password-here"),
        login(username="admin"),
        {"Authorization": "Basic not-base64!"},
        {"Authorization": f"Bearer {STAFF_PASSWORD}"},
    ],
)
def test_a_wrong_login_is_refused(tmp_path: Path, headers: dict[str, str]) -> None:
    client = client_for(with_password(tmp_path))

    assert client.get("/", headers=headers).status_code == 401


def test_the_right_login_opens_the_page(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path), address=OTHER_COMPUTER)

    response = client.get("/", headers=login())

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")


def test_name_and_password_are_both_compared_in_constant_time(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    compared: list[bytes] = []
    real = hmac.compare_digest
    monkeypatch.setattr(hmac, "compare_digest", lambda a, b: compared.append(b) or real(a, b))
    client = client_for(with_password(tmp_path))

    client.get("/", headers=login("wrong-password-here", username="admin"))

    assert sorted(compared) == sorted([b"staff", STAFF_PASSWORD.encode()])


def test_ten_wrong_logins_lock_that_address_and_nobody_else(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path))
    attacker = {"X-Forwarded-For": OTHER_COMPUTER}
    for _ in range(10):
        assert client.get("/", headers={**login("guess"), **attacker}).status_code == 401

    locked = client.get("/", headers={**login(), **attacker})

    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0
    assert client.get("/", headers=login()).status_code == 200


def test_a_forged_address_does_not_avoid_the_lock(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path))
    for attempt in range(10):
        forged = {"X-Forwarded-For": f"198.51.100.{attempt}, {OTHER_COMPUTER}"}
        client.get("/", headers={**login("guess"), **forged})

    response = client.get("/", headers={**login("guess"), "X-Forwarded-For": f"192.0.2.1, {OTHER_COMPUTER}"})

    assert response.status_code == 429


def through_the_proxy(address: str, password: str = STAFF_PASSWORD) -> dict[str, str]:
    """The headers of a login that a proxy of ours has passed on for `address`."""
    return {**login(password), "X-Forwarded-For": address}


@pytest.mark.parametrize("sender", [THIS_COMPUTER, "10.0.5.9", "fd00::9"])
def test_a_new_forged_address_for_every_guess_does_not_avoid_the_lock(tmp_path: Path, sender: str) -> None:
    """Every private address counts as a proxy of ours, so a caller there can name any other address."""
    client = client_for(with_password(tmp_path), address=sender)
    answers = [
        client.get("/", headers=through_the_proxy(f"198.51.100.{guess}", "guess")).status_code
        for guess in range(1, 121)
    ]

    assert answers == [401] * 100 + [429] * 20
    locked = client.get("/", headers=through_the_proxy("192.0.2.77"))
    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0


def test_the_two_ways_to_write_an_address_are_the_same_sender(tmp_path: Path) -> None:
    app = create_app(settings_override=with_password(tmp_path))
    clients = [
        TestClient(app, base_url="http://localhost", client=(address, 50000))
        for address in ("10.0.5.9", "::ffff:10.0.5.9")
    ]
    for guess in range(1, 101):
        clients[guess % 2].get("/", headers=through_the_proxy(f"198.51.100.{guess}", "guess"))

    for client in clients:
        assert client.get("/", headers=through_the_proxy("192.0.2.77")).status_code == 429


def test_strangers_cannot_lock_out_staff_who_have_logged_in_before(tmp_path: Path) -> None:
    """All visitors from the internet share the proxy as their sender."""
    client = client_for(with_password(tmp_path), address="172.18.0.2")
    assert client.get("/", headers=through_the_proxy(OTHER_COMPUTER)).status_code == 200
    for guess in range(1, 121):
        client.get("/", headers=through_the_proxy(f"198.51.100.{guess}", "guess"))

    assert client.get("/", headers=through_the_proxy("192.0.2.77")).status_code == 429
    assert client.get("/", headers=through_the_proxy(OTHER_COMPUTER)).status_code == 200


def test_an_address_of_staff_still_has_its_own_limit(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path), address="172.18.0.2")
    client.get("/", headers=through_the_proxy(OTHER_COMPUTER))
    for _ in range(10):
        assert client.get("/", headers=through_the_proxy(OTHER_COMPUTER, "guess")).status_code == 401

    assert client.get("/", headers=through_the_proxy(OTHER_COMPUTER)).status_code == 429


def test_asking_without_a_login_never_counts_as_a_wrong_login(tmp_path: Path) -> None:
    client = client_for(with_password(tmp_path))
    for _ in range(15):
        client.get("/")

    assert client.get("/", headers=login()).status_code == 200


def test_without_a_password_only_this_computer_is_allowed(tmp_path: Path) -> None:
    settings = settings_for(tmp_path)

    assert client_for(settings, address=THIS_COMPUTER).get("/").status_code == 200
    assert client_for(settings, address=OTHER_COMPUTER).get("/").status_code == 403
    assert client_for(settings, address="192.168.0.20").get("/").status_code == 403


def test_without_a_password_a_website_that_points_its_name_here_is_refused(tmp_path: Path) -> None:
    client = client_for(settings_for(tmp_path))

    assert client.get("/", headers={"Host": "evil.example"}).status_code == 403


@pytest.mark.parametrize(
    ("address", "forwarded"),
    [("192.168.0.20", THIS_COMPUTER), (THIS_COMPUTER, OTHER_COMPUTER), (THIS_COMPUTER, "192.168.0.20")],
)
def test_without_a_password_a_forwarded_request_is_not_this_computer(
    tmp_path: Path, address: str, forwarded: str
) -> None:
    client = client_for(settings_for(tmp_path), address=address)

    assert client.get("/", headers={"X-Forwarded-For": forwarded}).status_code == 403


@pytest.mark.parametrize(
    "headers",
    [
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
        {"Origin": "https://evil.example"},
        {"Origin": "null"},
        {"Sec-Fetch-Site": "same-origin", "Origin": "https://evil.example"},
    ],
)
def test_a_post_from_another_website_is_refused(tmp_path: Path, headers: dict[str, str]) -> None:
    client = client_for(with_password(tmp_path))

    response = client.post(GENERATE, headers={**login(), **headers})

    assert response.status_code == 403


@pytest.mark.parametrize(
    "headers",
    [{}, {"Sec-Fetch-Site": "same-origin"}, {"Origin": "http://localhost"}],
)
def test_a_post_from_our_own_page_reaches_the_form_check(tmp_path: Path, headers: dict[str, str]) -> None:
    client = client_for(with_password(tmp_path))

    response = client.post(GENERATE, headers={**login(), **headers})

    assert response.status_code == 422  # no picture was sent


def test_api_docs_are_closed_in_production_and_open_to_staff_elsewhere(tmp_path: Path) -> None:
    production = client_for(with_password(tmp_path, vm_env="production"))
    development = client_for(with_password(tmp_path, vm_env="development"))

    for path in ("/docs", "/redoc", "/openapi.json"):
        assert production.get(path, headers=login()).status_code == 404
        assert development.get(path, headers=login()).status_code == 200


@pytest.mark.parametrize("path", ["/", "/api/v1/health", "/no-such-page"])
def test_every_answer_has_the_safety_headers(tmp_path: Path, path: str) -> None:
    client = client_for(with_password(tmp_path))

    for headers in ({}, login()):
        answer = client.get(path, headers=headers).headers
        assert answer["x-content-type-options"] == "nosniff"
        assert answer["x-frame-options"] == "DENY"
        assert answer["cache-control"] == "no-store"
