"""Fixtures shared by all tests."""

from __future__ import annotations

from pathlib import Path

import pytest

from scripts.sample_garments import SAMPLE_GARMENTS, draw_garment


@pytest.fixture(scope="session")
def all_dress_fixtures(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    """One plain drawn garment picture for every garment type."""
    folder = tmp_path_factory.mktemp("garments")
    pictures = {case_id: folder / f"{case_id}.png" for case_id in SAMPLE_GARMENTS}
    for case_id, path in pictures.items():
        path.write_bytes(draw_garment(SAMPLE_GARMENTS[case_id]))
    return pictures
