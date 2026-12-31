"""Shared helpers: isolated settings and test clients that act like a browser on a known address."""

from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from model.vton_engine import MODEL_DIR, TryOnRequest

STAFF_PASSWORD = "ci-only-staff-password"
THIS_COMPUTER = "127.0.0.1"
OTHER_COMPUTER = "203.0.113.7"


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
    """An ordinary dress for the front view of the studio model, unless changed."""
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
        **changes,
    }
    return TryOnRequest(**values)
