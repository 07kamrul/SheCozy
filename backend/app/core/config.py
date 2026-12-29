"""Application settings loaded from environment variables (validated at startup)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PG_SCHEMES_TO_NORMALIZE = frozenset({"postgres", "postgresql", "postgresql+asyncpg"})


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="SC_", extra="ignore")

    env: Literal["local", "test", "staging", "production"] = "local"
    app_name: str = "SheCozy API"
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

    jwt_secret: str = Field(default="change-me-in-production-please-32+chars", min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 30

    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    otp_debug: bool = False  # when True the OTP is returned in API responses (local/test only)

    cors_origins: list[str] = ["http://localhost:4200", "http://localhost:4300"]
    storefront_url: str = "http://localhost:4200"
    api_public_url: str = "http://localhost:8000"
    site_url: str = "http://localhost:4200"  # public storefront origin used for sitemap/robots URLs

    # Social login (unset → POST /auth/social answers 503 SOCIAL_LOGIN_DISABLED)
    google_client_id: str | None = None
    facebook_app_id: str | None = None
    facebook_app_secret: str | None = None

    # Storage
    media_root: str = "./media"
    media_url: str = "http://localhost:8000/media"

    # Providers
    sms_provider: Literal["console", "bulksmsbd"] = "console"
    sms_api_key: str | None = None
    sms_sender_id: str | None = None
    email_provider: Literal["console", "smtp"] = "console"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    email_from: str = "SheCozy <no-reply@shecozy.com.bd>"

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

    @model_validator(mode="after")
    def _check_production(self) -> "Settings":
        if self.env == "production":
            if self.jwt_secret.startswith("change-me") or self.otp_debug or self.debug:
                raise ValueError(
                    "Insecure production settings: set SC_JWT_SECRET and disable debug/otp_debug"
                )
            if self.courier_webhook_secret.startswith("change-me"):
                raise ValueError("Set SC_COURIER_WEBHOOK_SECRET in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
