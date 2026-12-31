"""Shared helpers: isolated settings, test clients that act like a browser, and stand-ins for slow parts."""

from __future__ import annotations

import base64
import io
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app
from app.services.reel_composer import FinishedReel
from model.vton_engine import MODEL_DIR, TryOnRequest

GENERATE = "/api/v1/reels/generate"
STAFF_PASSWORD = "ci-only-staff-password"
THIS_COMPUTER = "127.0.0.1"
OTHER_COMPUTER = "203.0.113.7"
SPACE_URL = "https://ci-only.hf.space/run"
# The name that staff see, and the settings that make it the engine.
PROVIDERS: dict[str, dict[str, str]] = {
    "FASHN AI": {"vm_fashn_api_key": "ci-only-key"},
    "Replicate": {"vm_replicate_api_token": "ci-only-key"},
    "Hugging Face": {"vm_hf_token": "ci-only-key", "vm_hf_vton_url": SPACE_URL},
}
PICTURE_ADDRESSES = {
    "api.fashn.ai": "https://cdn.fashn.ai/out.png",
    "api.replicate.com": "https://replicate.delivery/out.png",
}


def settings_for(tmp_path: Path, **overrides: Any) -> Settings:
    """Settings that never read a developer's .env, never leave tmp_path and never use the network."""
    values: dict[str, Any] = {
        "vm_env": "test",
        "vm_vton_backend": "auto",
        "vm_tmp_dir": str(tmp_path / "work"),
        "vm_allow_network_tts": False,
        **overrides,
    }
    return Settings(_env_file=None, **values)


def login(password: str = STAFF_PASSWORD, username: str = "staff") -> dict[str, str]:
    token = base64.b64encode(f"{username}:{password}".encode()).decode("ascii")
    return {"Authorization": f"Basic {token}"}


def client_for(settings: Settings, *, address: str = THIS_COMPUTER, **kwargs: Any) -> TestClient:
    app = create_app(settings_override=settings)
    return TestClient(app, base_url="http://localhost", client=(address, 50000), **kwargs)


def tryon_request(garment: Path, **changes: Any) -> TryOnRequest:
    """An ordinary dress for the front view of the studio model, confirmed by staff, unless changed."""
    values: dict[str, Any] = {
        "garment_path": garment,
        "garment_case": "full_dress",
        "presentation_mode": "studio_model",
        "avatar_id": "studio_front_full",
        "avatar_path": MODEL_DIR / "avatars" / "studio_front_full.png",
        "body_box": (0.34, 0.2, 0.66, 0.93),
        "vton_category_local": "overall",
        "vton_category_fashn": "one-pieces",
        "vton_category_replicate": "dresses",
        "garment_prompt": "rose maxi dress",
        "photo_shows_only_clothes": True,
        **changes,
    }
    return TryOnRequest(**values)


class Clock:
    """A clock the test moves by hand."""

    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class Budget:
    """Remembers how many paid calls were reserved."""

    def __init__(self) -> None:
        self.used = 0

    def take(self, count: int = 1) -> None:
        self.used += count

    def give_back(self, count: int) -> None:
        self.used -= count


class FakeRenderer:
    """Writes a tiny file instead of a video and remembers which files existed at that moment."""

    def __init__(self) -> None:
        self.calls = 0
        self.files_while_rendering: list[str] = []
        self.before_finish: Callable[[], Any] = lambda: None

    async def __call__(self, plan: Any, pictures: Any, output: Path, **_options: Any) -> FinishedReel:
        self.calls += 1
        self.files_while_rendering = [path.name for path in output.parent.rglob("*") if path.is_file()]
        waiting = self.before_finish()
        if waiting is not None:
            await waiting
        output.write_bytes(b"video")
        return FinishedReel(
            path=output,
            scene_seconds=[2.5] * len(plan.scenes),
            voice_problem="No voice here.",
            silent_scenes=4,
        )


class FakeProvider:
    """Stands in for the computers of FASHN, Replicate and Hugging Face, and remembers every request."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.requests: list[httpx.Request] = []
        self.before_answer: Callable[[httpx.Request], Awaitable[Any] | None] = lambda _request: None

        async def answer(_transport: Any, request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            waiting = self.before_answer(request)
            if waiting is not None:
                await waiting
            return self._answer(request)

        monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", answer)

    @property
    def orders(self) -> list[str]:
        """Who was asked for a picture. Each of these requests contains the photo and costs money."""
        return [request.url.host for request in self.requests if request.method == "POST"]

    @staticmethod
    def _answer(request: httpx.Request) -> httpx.Response:
        host = request.url.host
        if host in PICTURE_ADDRESSES and request.method == "POST":
            return httpx.Response(200, json={"id": "abc"})
        if host in PICTURE_ADDRESSES:
            return httpx.Response(200, json={"status": "completed", "output": [PICTURE_ADDRESSES[host]]})
        picture = io.BytesIO()
        Image.linear_gradient("L").resize((512, 768)).convert("RGB").save(picture, format="PNG")
        return httpx.Response(200, content=picture.getvalue())
