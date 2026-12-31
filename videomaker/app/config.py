"""Environment configuration for SheCozy VideoMaker."""

from __future__ import annotations

from ipaddress import IPv4Network, IPv6Network, ip_network
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
MIN_STAFF_PASSWORD_LENGTH = 12
# Addresses only our own proxies can have: this computer, the Docker networks and other private ranges.
PRIVATE_NETWORKS = "127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,::1/128,fc00::/7,fe80::/10"

Network = IPv4Network | IPv6Network
BackendChoice = Literal["auto", "local_studio_fit", "local", "fashn", "replicate", "hf_space", "mock"]


def _parse_networks(value: str) -> tuple[Network, ...]:
    return tuple(ip_network(part.strip(), strict=False) for part in value.split(",") if part.strip())


def _from_base_dir(folder: str) -> Path:
    path = Path(folder)
    return path if path.is_absolute() else BASE_DIR / path


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        hide_input_in_errors=True,
    )

    vm_env: Literal["development", "test", "production"] = "development"
    vm_host: str = "127.0.0.1"
    vm_port: int = Field(default=8010, ge=1, le=65535)

    vm_staff_username: str = Field(default="staff", pattern=r"^[^:]+$")
    vm_staff_password: SecretStr = SecretStr("")
    vm_trusted_proxies: str = PRIVATE_NETWORKS

    vm_max_parallel_jobs: int = Field(default=2, ge=1, le=16)
    vm_max_reels_per_hour: int = Field(default=20, ge=1)
    vm_max_paid_calls_per_day: int = Field(default=60, ge=0)

    vm_vton_backend: BackendChoice = "auto"
    vm_fashn_api_key: SecretStr = SecretStr("")
    vm_replicate_api_token: SecretStr = SecretStr("")
    vm_hf_token: SecretStr = SecretStr("")
    vm_hf_vton_url: str = ""

    vm_model_cache_dir: str = ".model_cache"
    vm_tmp_dir: str = "tmp"
    vm_max_upload_mb: int = Field(default=10, ge=1, le=50)
    vm_ffmpeg_bin: str = "ffmpeg"
    vm_ffprobe_bin: str = "ffprobe"
    vm_job_ttl_seconds: int = Field(default=900, ge=60, le=86400)
    vm_job_timeout_seconds: int = Field(default=600, ge=60, le=3600)
    vm_allow_network_tts: bool = True

    @field_validator("vm_trusted_proxies")
    @classmethod
    def _proxies_are_networks(cls, value: str) -> str:
        _parse_networks(value)
        return value

    @model_validator(mode="after")
    def _production_needs_a_password(self) -> Self:
        too_short = len(self.vm_staff_password.get_secret_value()) < MIN_STAFF_PASSWORD_LENGTH
        if self.is_production and too_short:
            raise ValueError(
                f"VM_STAFF_PASSWORD must have at least {MIN_STAFF_PASSWORD_LENGTH} characters in production."
            )
        return self

    @property
    def is_production(self) -> bool:
        return self.vm_env == "production"

    @property
    def trusted_networks(self) -> tuple[Network, ...]:
        return _parse_networks(self.vm_trusted_proxies)

    @property
    def model_cache_path(self) -> Path:
        return _from_base_dir(self.vm_model_cache_dir)

    @property
    def tmp_path(self) -> Path:
        return _from_base_dir(self.vm_tmp_dir)

    @property
    def max_upload_bytes(self) -> int:
        return self.vm_max_upload_mb * 1024 * 1024


def get_settings() -> Settings:
    return Settings()
