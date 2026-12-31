"""Fixtures shared by all tests."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
import pytest

from app.services import reel_service
from scripts.sample_garments import SAMPLE_GARMENTS, draw_garment
from tests.helpers import FakeProvider, FakeRenderer


@pytest.fixture(autouse=True)
def no_real_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Providers are only ever stand-ins here: a test that would send something away fails."""

    async def refuse(_transport: Any, request: httpx.Request) -> httpx.Response:
        pytest.fail(f"a test tried to send a real request to {request.url.host}")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", refuse)


@pytest.fixture
def provider(no_real_network: None, monkeypatch: pytest.MonkeyPatch) -> FakeProvider:
    return FakeProvider(monkeypatch)


@pytest.fixture
def renderer(monkeypatch: pytest.MonkeyPatch) -> FakeRenderer:
    fake = FakeRenderer()
    monkeypatch.setattr(reel_service, "compose_reel", fake)
    return fake


@pytest.fixture(scope="session")
def all_dress_fixtures(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    """One plain drawn garment picture for every garment type."""
    folder = tmp_path_factory.mktemp("garments")
    pictures = {case_id: folder / f"{case_id}.png" for case_id in SAMPLE_GARMENTS}
    for case_id, path in pictures.items():
        path.write_bytes(draw_garment(SAMPLE_GARMENTS[case_id]))
    return pictures


@pytest.fixture
def form(all_dress_fixtures: dict[str, Path]) -> dict[str, Any]:
    """What the page sends for a dress when nothing else is chosen."""
    picture = all_dress_fixtures["full_dress"].read_bytes()
    return {
        "files": {"garment_image": ("dress.png", picture, "image/png")},
        "data": {"garment_case": "full_dress"},
    }
