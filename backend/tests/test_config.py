"""Settings: unprefixed environment names, their older SC_ names, and derived values."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings

NAMES = [
    "JWT_SECRET",
    "JWT_EXPIRE_HOURS",
    "ADMIN_BOOTSTRAP_EMAIL",
    "ADMIN_BOOTSTRAP_PASSWORD",
    "UPLOAD_DIR",
    "MAX_UPLOAD_MB",
    "SMTP_USERNAME",
    "SMTP_SENDER_EMAIL",
    "SMTP_SENDER_NAME",
    "SMTP_USE_TLS",
    "SC_JWT_SECRET",
    "SC_MEDIA_ROOT",
    "SC_SMTP_USER",
    "SC_TRUSTED_PROXIES",
]


@pytest.fixture(autouse=True)
def _no_inherited_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in NAMES:
        monkeypatch.delenv(name, raising=False)


def _settings(monkeypatch: pytest.MonkeyPatch, **env: str) -> Settings:
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    return Settings(_env_file=None)


def test_reads_unprefixed_names(monkeypatch: pytest.MonkeyPatch) -> None:
    s = _settings(
        monkeypatch,
        JWT_SECRET="n" * 32,
        JWT_EXPIRE_HOURS="12",
        UPLOAD_DIR="/app/uploads",
        MAX_UPLOAD_MB="10",
        SMTP_USERNAME="user@example.com",
        SMTP_SENDER_EMAIL="shop@example.com",
        SMTP_SENDER_NAME="Shop",
        SMTP_USE_TLS="false",
    )
    assert s.jwt_secret == "n" * 32
    assert s.access_token_seconds == 12 * 3600
    assert s.media_root == "/app/uploads"
    assert s.max_upload_bytes == 10 * 1024 * 1024
    assert s.smtp_user == "user@example.com"
    assert s.email_sender == "Shop <shop@example.com>"
    assert s.smtp_use_tls is False


def test_older_sc_names_still_work_and_blank_new_names_do_not_hide_them(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    s = _settings(
        monkeypatch, JWT_SECRET="", SC_JWT_SECRET="o" * 32, SC_MEDIA_ROOT="/app/media", SC_SMTP_USER="old"
    )
    assert (s.jwt_secret, s.media_root, s.smtp_user) == ("o" * 32, "/app/media", "old")


def test_unprefixed_name_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _settings(monkeypatch, UPLOAD_DIR="/new", SC_MEDIA_ROOT="/old").media_root == "/new"


def test_access_token_defaults_to_minutes(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _settings(monkeypatch).access_token_seconds == 15 * 60


def test_bootstrap_email_without_password_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValidationError, match="ADMIN_BOOTSTRAP_PASSWORD"):
        _settings(monkeypatch, ADMIN_BOOTSTRAP_EMAIL="a@example.com")


@pytest.mark.parametrize(
    "env",
    [
        {"ADMIN_BOOTSTRAP_EMAIL": "a@example.com", "ADMIN_BOOTSTRAP_PASSWORD": "s3cret"},  # too short
        {"ADMIN_BOOTSTRAP_PASSWORD": "s3cret-pass"},  # email missing
        {"JWT_SECRET": "s3cret-too-short"},
    ],
)
def test_startup_errors_never_show_secret_values(
    monkeypatch: pytest.MonkeyPatch, env: dict[str, str]
) -> None:
    with pytest.raises(ValidationError) as exc:
        _settings(monkeypatch, **env)
    assert "s3cret" not in str(exc.value)


def test_trusted_proxies_are_added_to_the_private_networks(monkeypatch: pytest.MonkeyPatch) -> None:
    s = _settings(monkeypatch, SC_TRUSTED_PROXIES=" 198.51.100.7/24, 2001:db8::/32, ")

    networks = {str(network) for network in s.trusted_networks}

    assert {"127.0.0.0/8", "172.16.0.0/12", "198.51.100.0/24", "2001:db8::/32"} <= networks


def test_a_trusted_proxy_that_is_not_a_network_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValidationError, match="trusted_proxies"):
        _settings(monkeypatch, SC_TRUSTED_PROXIES="my-cdn")
