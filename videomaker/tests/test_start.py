"""Starting: one process, a short message for a wrong setting, and a check that never stops the service."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app import __main__ as start
from app import main as app_main
from app.config import BASE_DIR
from tests.helpers import client_for, settings_for

SH = shutil.which("sh")
# Stands in for python in the container: writes down every call. The start-up check takes a moment.
PYTHON_STAND_IN = """#!/bin/sh
echo "python $*" >> calls.txt
case "$*" in *verify_all_cases*) sleep 1; echo "check finished" >> calls.txt; exit "$CHECK_RESULT" ;; esac
"""


def test_the_service_runs_as_exactly_one_process(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    started: dict[str, Any] = {}
    settings = settings_for(tmp_path, vm_host="0.0.0.0", vm_port=9000)
    monkeypatch.setattr(start, "get_settings", lambda: settings)
    monkeypatch.setattr(start.uvicorn, "run", lambda app, **options: started.update(options, app=app))

    start.main()

    assert started["app"].state.settings is settings
    assert started["workers"] == 1
    assert (started["host"], started["port"]) == ("0.0.0.0", 9000)
    assert started["proxy_headers"] is False  # the client address is worked out in app/security.py


def test_a_wrong_setting_stops_the_start_with_a_short_message_without_secrets() -> None:
    wrong = {
        "VM_ENV": "production",
        "VM_STAFF_PASSWORD": "too-short",
        "VM_FASHN_API_KEY": "fa-ci-only",
        "VM_PORT": "eighty",
    }

    results = [
        subprocess.run(
            [sys.executable, "-m", "app"],
            cwd=BASE_DIR,
            env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1", **settings},
            capture_output=True,
            text=True,
            timeout=120,
        )
        for settings in (wrong, {**wrong, "VM_PORT": "8010"})
    ]

    assert [result.returncode for result in results] == [1, 1]
    assert "VM_PORT: " in results[0].stderr
    assert "VM_STAFF_PASSWORD must have at least 12 characters" in results[1].stderr
    for result in results:
        assert "Traceback" not in result.stderr
        assert "too-short" not in result.stderr
        assert "fa-ci-only" not in result.stderr


def test_the_service_does_not_start_when_a_picture_of_the_model_is_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(app_main, "MODEL_DIR", tmp_path)

    with pytest.raises(RuntimeError, match="studio_front_full.png"), client_for(settings_for(tmp_path)):
        pass


@pytest.fixture
def start_container(tmp_path: Path) -> Callable[..., tuple[subprocess.CompletedProcess[str], list[str]]]:
    """Runs entrypoint.sh in tmp_path with stand-ins for python and FFmpeg."""
    if SH is None:
        pytest.skip("no POSIX shell on this computer")
    programs = tmp_path / "programs"
    programs.mkdir()
    for name in ("python", "ffmpeg", "ffprobe"):
        program = programs / name
        program.write_text(
            PYTHON_STAND_IN if name == "python" else "#!/bin/sh\n", encoding="utf-8", newline="\n"
        )
        program.chmod(0o755)
    script = tmp_path / "entrypoint.sh"
    script.write_text(
        (BASE_DIR / "entrypoint.sh").read_text(encoding="utf-8"), encoding="utf-8", newline="\n"
    )

    def run(**settings: str) -> tuple[subprocess.CompletedProcess[str], list[str]]:
        kept = {name: value for name, value in os.environ.items() if not name.startswith("VM_")}
        paths = os.pathsep.join([str(programs), os.environ["PATH"]])
        result = subprocess.run(
            [str(SH), "entrypoint.sh"],
            cwd=tmp_path,
            env={**kept, "PATH": paths, "APP_DIR": ".", "CHECK_RESULT": "0", **settings},
            capture_output=True,
            text=True,
            timeout=60,
        )
        calls = tmp_path / "calls.txt"
        return result, calls.read_text(encoding="utf-8").splitlines() if calls.exists() else []

    return run


def test_the_container_only_starts_the_service(start_container: Callable[..., Any]) -> None:
    result, calls = start_container()

    assert result.returncode == 0, result.stderr
    assert calls == ["python -m app"]


def test_a_failed_start_up_check_is_reported_and_does_not_stop_the_service(
    start_container: Callable[..., Any],
) -> None:
    result, calls = start_container(VM_RUN_VERIFY_ON_START="true", CHECK_RESULT="1")

    assert result.returncode == 0
    assert "python -m app" in calls
    assert "WARNING: the start-up check failed" in result.stderr


def test_the_service_does_not_wait_for_the_start_up_check(start_container: Callable[..., Any]) -> None:
    """A slow server would otherwise be reported as unhealthy, and be restarted, before the check is over."""
    result, calls = start_container(VM_RUN_VERIFY_ON_START="true")

    assert calls.index("python -m app") < calls.index("check finished")
    assert "The start-up check passed" in result.stdout


@pytest.mark.parametrize("setting", ["VM_FFMPEG_BIN", "VM_FFPROBE_BIN"])
def test_the_container_does_not_start_without_ffmpeg(
    start_container: Callable[..., Any], setting: str
) -> None:
    result, calls = start_container(**{setting: "no-such-program"})

    assert result.returncode == 1
    assert "no-such-program was not found" in result.stderr
    assert calls == []
