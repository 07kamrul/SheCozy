"""Tests for scripts/catalog_sync.sh: datastored/ is installed on deploy; scraping is opt-in."""

import os
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "catalog_sync.sh"
FAKE_PYTHON = """#!/bin/sh
case "$*" in *record-status*) echo "$*" >> "$STATUS_CALLS_FILE"; echo 42; exit 0 ;; esac
case "$*" in *scripts.*) echo "$*" >> "$CALLS_FILE" ;; esac
case "$*" in *"$FAIL_ON"*) echo "boom: simulated failure"; exit 3 ;; esac
"""


@pytest.fixture
def run_sync(tmp_path):
    fake = tmp_path / "python"
    fake.write_text(FAKE_PYTHON)
    fake.chmod(0o755)
    datastored = tmp_path / "datastored"
    datastored.mkdir()

    def _run(
        fail_on: str = "never-matches", **env: str
    ) -> tuple[subprocess.CompletedProcess, list[str], list[str]]:
        calls_file = tmp_path / "calls"
        status_calls_file = tmp_path / "status_calls"
        calls_file.write_text("")
        status_calls_file.write_text("")
        result = subprocess.run(
            ["sh", str(SCRIPT)],
            env={
                "PATH": os.environ["PATH"],
                "TMPDIR": str(tmp_path),
                "PYTHON": str(fake),
                "CALLS_FILE": str(calls_file),
                "STATUS_CALLS_FILE": str(status_calls_file),
                "FAIL_ON": fail_on,
                "UPLOAD_DIR": str(tmp_path / "media"),
                "SC_DATASTORED_DIR": str(datastored),
                **env,
            },
            capture_output=True,
            text=True,
            timeout=30,
        )
        return result, calls_file.read_text().splitlines(), status_calls_file.read_text().splitlines()

    return _run


def test_installs_datastored_without_scraping_or_overwriting_by_default(run_sync):
    result, calls, status_calls = run_sync()

    assert result.returncode == 0, result.stdout
    assert len(calls) == 1
    assert "install-dir" in calls[0]
    assert "--update-existing" not in calls[0]
    assert any("--state running" in c for c in status_calls)
    assert any("--state succeeded" in c and "--run-id 42" in c for c in status_calls)


def test_scrapes_after_datastored_when_enabled(run_sync):
    result, calls, status_calls = run_sync(SC_CATALOG_SYNC_SCRAPE="true")

    assert result.returncode == 0, result.stdout
    assert len(calls) == 3
    assert "install-dir" in calls[0]
    assert "scrape_brashopbd" in calls[1]
    assert calls[2].endswith("import")
    assert any("--state succeeded" in c for c in status_calls)


def test_failure_prints_the_reason_and_releases_the_lock(run_sync, tmp_path):
    result, _, status_calls = run_sync(fail_on="install-dir")

    assert result.returncode == 3
    assert "boom: simulated failure" in result.stdout
    assert not (tmp_path / "shecozy-catalog-sync.lock").exists()
    assert any("--state failed" in c and "--exit-code 3" in c for c in status_calls)


def test_fails_when_datastored_is_missing_and_scraping_is_off(run_sync, tmp_path):
    result, calls, status_calls = run_sync(SC_DATASTORED_DIR=str(tmp_path / "nope"))

    assert result.returncode != 0
    assert calls == []
    assert any("--state failed" in c for c in status_calls)
