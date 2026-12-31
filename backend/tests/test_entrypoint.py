"""Container entrypoint: the startup catalog load runs before the API but can never keep it down."""

import os
import shutil
import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest

ENTRYPOINT = Path(__file__).resolve().parent.parent / "entrypoint.sh"
LOAD_RAN = "catalog load ran"
API_STARTED = "API started"
WARNING = "WARNING: catalog load failed"


@pytest.fixture
def run_entrypoint(tmp_path: Path) -> Callable[[int], subprocess.CompletedProcess]:
    """Run the real entrypoint.sh with stand-ins for catalog_sync.sh and uvicorn."""
    shutil.copy(ENTRYPOINT, tmp_path / "entrypoint.sh")
    (tmp_path / "scripts").mkdir()
    load = tmp_path / "scripts" / "catalog_sync.sh"
    # Slow on purpose: if the load ever moves to the background, the API visibly starts first.
    load.write_text(f'sleep 1\necho "{LOAD_RAN}"\nexit "$LOAD_EXIT_CODE"\n', newline="\n")
    (tmp_path / "bin").mkdir()
    uvicorn = tmp_path / "bin" / "uvicorn"
    uvicorn.write_text(f'#!/bin/sh\necho "{API_STARTED}"\n', newline="\n")
    uvicorn.chmod(0o755)

    def _run(load_exit_code: int) -> subprocess.CompletedProcess:
        return subprocess.run(
            ["sh", str(tmp_path / "entrypoint.sh")],
            env={
                "PATH": f"{tmp_path / 'bin'}{os.pathsep}{os.environ['PATH']}",
                "TMPDIR": str(tmp_path),
                "SC_SKIP_MIGRATIONS": "true",
                "JWT_SECRET": "x" * 32,
                "SC_COURIER_WEBHOOK_SECRET": "x",
                "LOAD_EXIT_CODE": str(load_exit_code),
            },
            capture_output=True,
            text=True,
            timeout=30,
        )

    return _run


def test_api_still_starts_when_the_catalog_load_fails(run_entrypoint) -> None:
    result = run_entrypoint(load_exit_code=1)

    lines = result.stdout.splitlines()
    assert lines[-1] == API_STARTED, result.stdout + result.stderr
    assert any(line.startswith(WARNING) for line in lines)
    assert result.returncode == 0


def test_successful_load_finishes_before_the_api_starts_without_a_warning(run_entrypoint) -> None:
    result = run_entrypoint(load_exit_code=0)

    assert result.stdout.splitlines()[-2:] == [LOAD_RAN, API_STARTED], result.stdout + result.stderr
    assert WARNING not in result.stdout


def test_the_server_does_not_log_addresses_with_phone_numbers() -> None:
    """GET /orders/track?phone=... would end up in the access log of uvicorn."""
    start = ENTRYPOINT.read_text().strip().splitlines()[-1]
    assert start.startswith("exec uvicorn")
    assert "--no-access-log" in start
