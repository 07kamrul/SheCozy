"""Git holds source files only: a build file in it changes with every test run."""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BUILD_FILE = re.compile(r"(^|/)(__pycache__|node_modules|dist)/|\.py[cod]$|(^|/)\.coverage(\.|$)")


def test_no_build_file_is_tracked() -> None:
    git = shutil.which("git")
    if git is None or not (ROOT / ".git").exists():
        pytest.skip("not a git checkout")

    tracked = subprocess.run(
        [git, "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout.splitlines()

    assert [name for name in tracked if BUILD_FILE.search(name)] == []
