"""Settings are checked at start, and a mistake never prints a secret."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import Settings
from tests.helpers import STAFF_PASSWORD, settings_for


@pytest.mark.parametrize("password", ["", "short", "elevenchars"])
def test_production_refuses_to_start_without_a_long_enough_password(tmp_path: Path, password: str) -> None:
    with pytest.raises(ValidationError, match="VM_STAFF_PASSWORD"):
        settings_for(tmp_path, vm_env="production", vm_staff_password=password)


def test_production_starts_with_a_long_enough_password(tmp_path: Path) -> None:
    settings = settings_for(tmp_path, vm_env="production", vm_staff_password="twelve-chars")

    assert settings.is_production


def test_a_start_up_error_does_not_print_secrets(tmp_path: Path) -> None:
    with pytest.raises(ValidationError) as error:
        settings_for(tmp_path, vm_env="production", vm_staff_password="hunter2", vm_fashn_api_key="fa-secret")

    assert "hunter2" not in str(error.value)
    assert "fa-secret" not in str(error.value)


def test_settings_do_not_show_secrets_when_printed(tmp_path: Path) -> None:
    settings = settings_for(tmp_path, vm_staff_password=STAFF_PASSWORD, vm_fashn_api_key="fa-secret")

    assert STAFF_PASSWORD not in repr(settings)
    assert "fa-secret" not in repr(settings)


@pytest.mark.parametrize(
    "mistake",
    [
        {"vm_env": "prod"},
        {"vm_vton_backend": "fashion"},
        {"vm_trusted_proxies": "not-a-network"},
        {"vm_max_parallel_jobs": 0},
        {"vm_max_upload_mb": 0},
        {"vm_job_ttl_seconds": 5},
        {"vm_job_timeout_seconds": 5},
        {"vm_job_timeout_seconds": 86400},
    ],
)
def test_a_mistyped_setting_is_refused(tmp_path: Path, mistake: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        settings_for(tmp_path, **mistake)


def test_a_blank_variable_counts_as_not_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VM_JOB_TTL_SECONDS", "")
    monkeypatch.setenv("VM_FASHN_API_KEY", "")

    settings = Settings(_env_file=None)

    assert settings.vm_job_ttl_seconds == 900
