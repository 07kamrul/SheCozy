"""Application settings loaded from environment variables (validated at startup)."""

from email.utils import formataddr
from functools import lru_cache
from ipaddress import IPv4Network, IPv6Network, ip_network
from typing import Literal

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.brand import STORE_DOMAIN, STORE_NAME

# Loopback and private networks: where a reverse proxy on the same host or Docker network connects from.
PRIVATE_NETWORKS = tuple(
    ip_network(network)
    for network in (
        "127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "::1/128", "fc00::/7", "fe80::/10",
    )
)
_PG_SCHEMES_TO_NORMALIZE = frozenset({"postgres", "postgresql", "postgresql+asyncpg"})


def _parse_networks(value: str) -> list[IPv4Network | IPv6Network]:
    # Not strict, so 203.0.113.5/24 means its whole range here as it does in the storefront.
    return [ip_network(part.strip(), strict=False) for part in value.split(",") if part.strip()]


def _env(*names: str) -> AliasChoices:
    """Environment names for a setting, highest priority first (SC_* names keep older deployments working)."""
    return AliasChoices(*names)


class Settings(BaseSettings):
    # Blank variables count as unset, so an empty JWT_SECRET= never hides a filled-in SC_JWT_SECRET.
    # hide_input_in_errors keeps passwords and keys out of the startup error, and so out of container logs.
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="SC_",
        extra="ignore",
        env_ignore_empty=True,
        populate_by_name=True,
        hide_input_in_errors=True,
    )

    env: Literal["local", "test", "staging", "production"] = "local"
    app_name: str = f"{STORE_NAME} API"
    api_prefix: str = "/api/v1"
    debug: bool = False

    database_url: str = "postgresql+psycopg://postgres@localhost:5433/shecozy"

    @field_validator("database_url")
    @classmethod
    def _use_installed_pg_driver(cls, value: str) -> str:
        """Rewrite postgres://, postgresql:// or +asyncpg URLs to the installed psycopg driver."""
        scheme, sep, rest = value.partition("://")
        if sep and scheme in _PG_SCHEMES_TO_NORMALIZE:
            return f"postgresql+psycopg://{rest}"
        return value
    redis_url: str | None = None  # None → in-memory cache/rate-limit, eager tasks
    response_cache_max_mb: int = Field(default=64, ge=0)  # public response cache per process; 0 disables it

    jwt_secret: str = Field(
        default="change-me-in-production-please-32+chars",
        min_length=32,
        validation_alias=_env("JWT_SECRET", "SC_JWT_SECRET"),
    )
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = Field(default=15, gt=0)
    # When set, replaces access_token_minutes (see access_token_seconds).
    jwt_expire_hours: int | None = Field(
        default=None, gt=0, validation_alias=_env("JWT_EXPIRE_HOURS", "SC_JWT_EXPIRE_HOURS")
    )
    refresh_token_days: int = 30

    # First super admin, created by app.seed. An existing account is left alone, unless it still has the
    # default password that older versions published: that one is blocked and replaced.
    admin_bootstrap_email: str | None = Field(
        default=None, validation_alias=_env("ADMIN_BOOTSTRAP_EMAIL", "SC_ADMIN_BOOTSTRAP_EMAIL")
    )
    admin_bootstrap_password: str | None = Field(
        default=None,
        min_length=8,
        validation_alias=_env("ADMIN_BOOTSTRAP_PASSWORD", "SC_ADMIN_BOOTSTRAP_PASSWORD"),
    )
    admin_login_url: str | None = Field(
        default=None, validation_alias=_env("ADMIN_LOGIN_URL", "SC_ADMIN_LOGIN_URL")
    )  # not used yet

    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    otp_debug: bool = False  # when True the OTP is returned in API responses (local/test only)

    cors_origins: list[str] = ["http://localhost:4200", "http://localhost:4300"]
    storefront_url: str = "http://localhost:4200"
    api_public_url: str = "http://localhost:8000"
    site_url: str = "http://localhost:4200"  # public storefront origin used for sitemap/robots URLs

    # Public proxies or CDNs whose X-Forwarded-For entries are believed: comma-separated CIDRs, the same
    # format as the storefront's setting. Loopback and private networks are always believed.
    trusted_proxies: str = ""

    @field_validator("trusted_proxies")
    @classmethod
    def _check_trusted_proxies(cls, value: str) -> str:
        _parse_networks(value)
        return value

    @property
    def trusted_networks(self) -> list[IPv4Network | IPv6Network]:
        return [*PRIVATE_NETWORKS, *_parse_networks(self.trusted_proxies)]

    # Social login (unset → POST /auth/social answers 503 SOCIAL_LOGIN_DISABLED)
    google_client_id: str | None = None
    facebook_app_id: str | None = None
    facebook_app_secret: str | None = None

    # Storage
    media_root: str = Field(default="./media", validation_alias=_env("UPLOAD_DIR", "SC_MEDIA_ROOT"))
    max_upload_mb: int = Field(default=10, gt=0, validation_alias=_env("MAX_UPLOAD_MB", "SC_MAX_UPLOAD_MB"))
    media_url: str = "/media"

    # Providers
    sms_provider: Literal["console", "bulksmsbd"] = "console"
    sms_api_key: str | None = None
    sms_sender_id: str | None = None
    email_provider: Literal["console", "smtp"] = "console"
    smtp_host: str | None = Field(default=None, validation_alias=_env("SMTP_HOST", "SC_SMTP_HOST"))
    smtp_port: int = Field(default=587, validation_alias=_env("SMTP_PORT", "SC_SMTP_PORT"))
    smtp_user: str | None = Field(default=None, validation_alias=_env("SMTP_USERNAME", "SC_SMTP_USER"))
    smtp_password: str | None = Field(
        default=None, validation_alias=_env("SMTP_PASSWORD", "SC_SMTP_PASSWORD")
    )
    smtp_use_tls: bool = Field(default=True, validation_alias=_env("SMTP_USE_TLS", "SC_SMTP_USE_TLS"))
    smtp_sender_email: str | None = Field(
        default=None, validation_alias=_env("SMTP_SENDER_EMAIL", "SC_SMTP_SENDER_EMAIL")
    )
    smtp_sender_name: str = Field(
        default=STORE_NAME, validation_alias=_env("SMTP_SENDER_NAME", "SC_SMTP_SENDER_NAME")
    )
    # used when smtp_sender_email is unset
    email_from: str = f"{STORE_NAME} <no-reply@{STORE_DOMAIN}>"
    # Receives contact-form messages; unset -> the support email from the admin settings.
    contact_recipient: str | None = Field(
        default=None, validation_alias=_env("CONTACT_RECIPIENT", "SC_CONTACT_RECIPIENT")
    )

    bkash_base_url: str = "https://tokenized.sandbox.bka.sh/v1.2.0-beta"
    bkash_app_key: str | None = None
    bkash_app_secret: str | None = None
    bkash_username: str | None = None
    bkash_password: str | None = None

    sslcommerz_base_url: str = "https://sandbox.sslcommerz.com"
    sslcommerz_store_id: str | None = None
    sslcommerz_store_password: str | None = None

    steadfast_base_url: str = "https://portal.packzy.com/api/v1"
    steadfast_api_key: str | None = None
    steadfast_secret_key: str | None = None
    courier_webhook_secret: str = "change-me-webhook-secret"

    sentry_dsn: str | None = None
    image_embedder: Literal["histogram", "clip"] = "histogram"

    # Business rules
    unpaid_reservation_minutes: int = 30
    cod_otp_threshold: int = 3000
    max_orders_per_phone_per_hour: int = 5

    @property
    def access_token_seconds(self) -> int:
        if self.jwt_expire_hours is not None:
            return self.jwt_expire_hours * 3600
        return self.access_token_minutes * 60

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def email_sender(self) -> str:
        if self.smtp_sender_email:
            return formataddr((self.smtp_sender_name, self.smtp_sender_email))
        return self.email_from

    @model_validator(mode="after")
    def _check_admin_bootstrap(self) -> "Settings":
        if bool(self.admin_bootstrap_email) != bool(self.admin_bootstrap_password):
            raise ValueError("Set both ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD, or neither")
        return self

    @model_validator(mode="after")
    def _check_production(self) -> "Settings":
        if self.env == "production":
            if self.jwt_secret.startswith("change-me") or self.otp_debug or self.debug:
                raise ValueError(
                    "Insecure production settings: set JWT_SECRET and disable debug/otp_debug"
                )
            if self.courier_webhook_secret.startswith("change-me"):
                raise ValueError("Set SC_COURIER_WEBHOOK_SECRET in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
