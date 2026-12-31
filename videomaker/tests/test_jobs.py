"""Work folders: only our own are touched, and none outlives its keep time."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from app.jobs import WorkFolders
from app.main import create_app
from tests.helpers import settings_for


class Clock:
    """A clock the test moves by hand."""

    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def finished_video(folders: WorkFolders) -> tuple[str, Path]:
    folder = folders.create()
    video = folder / "reel.mp4"
    video.write_bytes(b"video")
    return folders.publish(folder, video), video


async def test_a_finished_video_can_be_fetched_until_its_time_is_up(tmp_path: Path) -> None:
    clock = Clock()
    folders = WorkFolders(tmp_path / "work", keep_seconds=60, clock=clock)
    job_id, video = finished_video(folders)
    clock.now += 59
    assert folders.video(job_id) == video

    clock.now += 1

    assert folders.video(job_id) is None
    await folders.clean_up()
    assert not video.parent.exists()


async def test_clean_up_leaves_running_work_and_other_peoples_files_alone(tmp_path: Path) -> None:
    root = tmp_path / "work"
    root.mkdir()
    (root / "notes.txt").write_text("not ours")
    (root / "other_folder").mkdir()
    folders = WorkFolders(root, keep_seconds=60)
    running = folders.create()

    await folders.clean_up()

    assert running.is_dir()
    assert (root / "notes.txt").exists()
    assert (root / "other_folder").is_dir()


async def test_left_over_folders_from_an_earlier_run_are_removed(tmp_path: Path) -> None:
    root = tmp_path / "work"
    left_over = root / "sc_vm_crashed"
    left_over.mkdir(parents=True)
    (left_over / "garment.png").write_bytes(b"picture")

    await WorkFolders(root, keep_seconds=60).clean_up()

    assert not left_over.exists()


async def test_a_folder_that_could_not_be_deleted_is_tried_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    folders = WorkFolders(tmp_path / "work", keep_seconds=60)
    folder = folders.create()
    with monkeypatch.context() as patch:
        patch.setattr("app.jobs.shutil.rmtree", lambda *_args, **_kwargs: None)  # a file is still open
        folders.discard(folder)
    assert folder.exists()

    await folders.clean_up()

    assert not folder.exists()


async def test_the_service_cleans_up_at_start_on_time_and_at_stop(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.main.CLEAN_UP_SECONDS", 0.05)
    left_over = tmp_path / "work" / "sc_vm_crashed"
    left_over.mkdir(parents=True)
    app = create_app(settings_override=settings_for(tmp_path))

    async with app.router.lifespan_context(app):
        assert not left_over.exists()
        left_over.mkdir()
        await asyncio.sleep(0.5)
        assert not left_over.exists()
        _, video = finished_video(app.state.folders)

    assert not video.parent.exists()
