"""The container: closed by default, limited, reproducible, and with every setting within reach."""

from __future__ import annotations

import re
import tomllib
from typing import Any

import pytest
import yaml
from pydantic import SecretStr, ValidationError

from app.config import BASE_DIR, Settings

SETTINGS = {name.upper() for name in Settings.model_fields}
ONLY_FOR_THE_CONTAINER = {"VM_RUN_VERIFY_ON_START"}  # read by entrypoint.sh
FIXED_BY_THE_IMAGE = {"VM_TMP_DIR", "VM_MODEL_CACHE_DIR", "VM_FFMPEG_BIN", "VM_FFPROBE_BIN"}


def read(name: str) -> str:
    return (BASE_DIR / name).read_text(encoding="utf-8")


def instructions(name: str) -> list[str]:
    """The lines of a Dockerfile or ignore file without comments; continued lines are joined."""
    text = "\n".join(line for line in read(name).splitlines() if not line.lstrip().startswith("#"))
    return [line.strip() for line in re.sub(r"\\\n\s*", "", text).splitlines() if line.strip()]


@pytest.fixture(scope="module")
def service() -> dict[str, Any]:
    return yaml.safe_load(read("docker-compose.dokploy.yml"))["services"]["videomaker"]


def test_no_port_is_published(service: dict[str, Any]) -> None:
    assert "ports" not in service
    assert service["expose"] == ["8010"]


def test_the_container_runs_in_production_mode_and_not_without_a_password(service: dict[str, Any]) -> None:
    assert service["environment"]["VM_ENV"] == "production"
    assert service["environment"]["VM_STAFF_PASSWORD"].startswith("${VM_STAFF_PASSWORD:?")


def test_every_setting_can_be_changed_from_outside(service: dict[str, Any]) -> None:
    assert set(service["environment"]) == (SETTINGS - FIXED_BY_THE_IMAGE) | ONLY_FOR_THE_CONTAINER


def test_defaults_are_only_written_down_in_the_code(service: dict[str, Any]) -> None:
    fixed = {"VM_ENV", "VM_HOST", "VM_PORT", "VM_STAFF_PASSWORD"}

    for name, value in service["environment"].items():
        assert name in fixed or value == f"${{{name}:-}}"


def test_the_container_has_limits_and_no_extra_rights(service: dict[str, Any]) -> None:
    assert service["mem_limit"]
    assert service["pids_limit"]
    assert service["security_opt"] == ["no-new-privileges:true"]
    assert service["cap_drop"] == ["ALL"]
    assert service["read_only"] is True
    assert {place.split(":")[0] for place in service["tmpfs"]} == {"/tmp", "/app/tmp"}


def test_the_example_file_lists_every_setting_and_no_secret() -> None:
    values = dict(re.findall(r"^(VM_\w+)=(.*)$", read(".env.example"), re.MULTILINE))

    assert set(values) == SETTINGS | ONLY_FOR_THE_CONTAINER
    for name, field in Settings.model_fields.items():
        if field.annotation is SecretStr:
            assert values[name.upper()] == ""


def test_the_example_file_shows_the_real_defaults() -> None:
    values = dict(re.findall(r"^(VM_\w+)=(.*)$", read(".env.example"), re.MULTILINE))
    shown = {name.lower(): value for name, value in values.items() if value and name in SETTINGS}

    assert Settings(_env_file=None, **shown) == Settings(_env_file=None)


@pytest.mark.parametrize(
    "name",
    [
        "entrypoint.sh",
        "Dockerfile",
        "docker-compose.dokploy.yml",
        ".env.example",
        "README.md",
        "app/config.py",
    ],
)
def test_the_number_of_workers_cannot_be_changed(name: str) -> None:
    """Limits and finished videos live in the memory of one process."""
    assert "WORKERS" not in read(name).upper()


def test_the_image_uses_pinned_versions_and_an_ordinary_user() -> None:
    lines = instructions("Dockerfile")

    bases = [line.split()[1] for line in lines if line.startswith("FROM ")]
    assert bases
    assert all(re.fullmatch(r"[\w./-]+:\d[\w.-]*", base) for base in bases)
    assert any(re.search(r"pip install .*\buv==\d+\.\d+\.\d+", line) for line in lines)
    assert any(line.startswith("RUN uv sync --locked --no-dev --extra voice") for line in lines)
    assert next(line for line in lines if line.startswith("USER ")) != "USER root"
    start = next(index for index, line in enumerate(lines) if line.startswith("ENTRYPOINT"))
    assert any(line.startswith("USER ") for line in lines[:start])
    assert lines[start] == 'ENTRYPOINT ["/app/entrypoint.sh"]'


def test_the_image_alone_does_not_start_without_a_password() -> None:
    """Started without the compose file, it must not run in development mode."""
    lines = instructions("Dockerfile")
    last_stage = lines[max(index for index, line in enumerate(lines) if line.startswith("FROM ")) :]
    fixed = " ".join(line for line in last_stage if line.startswith("ENV "))
    settings = {name.lower(): value for name, value in re.findall(r"(VM_\w+)=(\S+)", fixed)}
    assert settings["vm_host"] == "0.0.0.0"  # reachable from outside, so it needs the login

    with pytest.raises(ValidationError, match="VM_STAFF_PASSWORD"):
        Settings(_env_file=None, **{"vm_staff_password": "", **settings})


def test_the_image_can_draw_bangla() -> None:
    install = next(line for line in instructions("Dockerfile") if "apt-get install" in line)

    for package in ("ffmpeg", "fonts-noto-core", "libfribidi0"):
        assert package in install.split()


def test_only_what_the_image_needs_is_sent_to_the_build() -> None:
    copied = {
        source.removeprefix("./").rstrip("/")
        for line in instructions("Dockerfile")
        if line.startswith("COPY ") and "--from=" not in line
        for source in line.split()[1:-1]
    }
    rules = instructions(".dockerignore")

    assert rules[0] == "*"
    assert {rule.removeprefix("!").rstrip("/") for rule in rules if rule.startswith("!")} == copied
    assert "tests" not in copied
    assert "**/__pycache__" in rules


def test_the_lock_file_belongs_to_the_project_file() -> None:
    project = tomllib.loads(read("pyproject.toml"))
    packages = {package["name"]: package for package in tomllib.loads(read("uv.lock"))["package"]}
    ours = packages[project["project"]["name"]]
    wanted = [
        *project["project"]["dependencies"],
        *(name for extra in project["project"]["optional-dependencies"].values() for name in extra),
    ]

    locked = {(entry["name"], entry["specifier"]) for entry in ours["metadata"]["requires-dist"]}

    split = [re.fullmatch(r"([\w-]+)(?:\[\w+\])?(.*)", requirement) for requirement in wanted]
    assert {(found[1].lower(), found[2]) for found in split if found} == locked
    assert "edge-tts" in packages
