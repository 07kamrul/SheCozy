"""Short-lived work folders and finished videos. Nothing here outlives its keep time or a restart."""

from __future__ import annotations

import asyncio
import secrets
import shutil
import tempfile
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

FOLDER_PREFIX = "sc_vm_"


@dataclass(frozen=True)
class FinishedVideo:
    path: Path
    folder: Path
    expires_at: float


class WorkFolders:
    """One folder per video under `root`. Only folders named sc_vm_* are ever deleted.

    The service runs as one process, so every sc_vm_* folder that is not in use here is a left-over.
    """

    def __init__(self, root: Path, keep_seconds: int, clock: Callable[[], float] = time.monotonic) -> None:
        self._root = root.resolve()
        self._keep_seconds = keep_seconds
        self._clock = clock
        self._running: set[Path] = set()
        self._videos: dict[str, FinishedVideo] = {}

    def create(self) -> Path:
        self._root.mkdir(parents=True, exist_ok=True)
        folder = Path(tempfile.mkdtemp(prefix=FOLDER_PREFIX, dir=self._root))
        self._running.add(folder)
        return folder

    def publish(self, folder: Path, video: Path) -> str:
        """Keep a finished video for its keep time and return the id it can be fetched with."""
        job_id = secrets.token_urlsafe(16)
        self._videos[job_id] = FinishedVideo(video, folder, self._clock() + self._keep_seconds)
        self._running.discard(folder)
        return job_id

    def video(self, job_id: str) -> Path | None:
        found = self._videos.get(job_id)
        return found.path if found and found.expires_at > self._clock() else None

    def discard(self, folder: Path) -> None:
        """Delete a folder now. Nothing is awaited, so this also works while a request is being cancelled."""
        self._running.discard(folder)
        shutil.rmtree(folder, ignore_errors=True)

    async def clean_up(self) -> None:
        """Delete every folder that is not in use, including those an earlier try could not delete."""
        now = self._clock()
        self._videos = {job_id: video for job_id, video in self._videos.items() if video.expires_at > now}
        in_use = self._running | {video.folder for video in self._videos.values()}
        # Listed before the first await: a folder created later cannot be in this list.
        unused = [folder for folder in self._root.glob(f"{FOLDER_PREFIX}*") if folder not in in_use]
        await asyncio.to_thread(_delete_folders, unused)

    async def close(self) -> None:
        """Delete everything, because the service is stopping."""
        self._running.clear()
        self._videos.clear()
        await self.clean_up()


def _delete_folders(folders: list[Path]) -> None:
    for folder in folders:
        if folder.is_dir() and not folder.is_symlink():
            shutil.rmtree(folder, ignore_errors=True)
