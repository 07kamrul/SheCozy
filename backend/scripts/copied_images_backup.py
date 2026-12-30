"""Backup for scripts.remove_copied_images: one .tar file that is read back and compared before it counts."""

import hashlib
import io
import json
import tarfile
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from itertools import count
from pathlib import Path
from typing import IO, Any

INDEX_FILE = "image-index.json"


class BackupError(Exception):
    pass


def _free_name(folder: Path) -> Path:
    """A backup never replaces an earlier one, not even one from the same second."""
    stamp = f"copied-images-{datetime.now(UTC):%Y%m%d-%H%M%S}"
    names = (f"{stamp}{f'-{number}' if number > 1 else ''}.tar" for number in count(1))
    return next(path for name in names if not (path := folder / name).exists())


def _write(target: Path, root: Path, files: Sequence[Path], index: Sequence[Mapping[str, Any]]) -> None:
    rows = json.dumps(index, default=str, indent=1).encode()
    header = tarfile.TarInfo(INDEX_FILE)
    header.size = len(rows)
    with tarfile.open(target, "x", dereference=True) as tar:
        tar.addfile(header, io.BytesIO(rows))
        for file in files:
            tar.add(file, arcname=file.relative_to(root).as_posix())


def _digest(data: IO[bytes] | None) -> str | None:
    if data is None:
        return None
    with data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def _compare(backup: Path, root: Path, files: Sequence[Path]) -> None:
    with tarfile.open(backup) as tar:
        saved = {m.name: _digest(tar.extractfile(m)) for m in tar if m.name != INDEX_FILE}
    originals = {file.relative_to(root).as_posix(): _digest(file.open("rb")) for file in files}
    if saved != originals:
        raise BackupError("The backup differs from the images. Check the disk and run this again.")


def save_backup(
    folder: Path, root: Path, files: Sequence[Path], index: Sequence[Mapping[str, Any]]
) -> Path:
    """Save the files (named as they are under root) and their database rows. Returns the finished .tar.

    Raises OSError or BackupError when the backup is not complete, and leaves no file behind then.
    """
    folder.mkdir(parents=True, exist_ok=True)
    target = _free_name(folder)
    unfinished = target.with_suffix(".part")
    try:
        _write(unfinished, root, files, index)
        _compare(unfinished, root, files)
        return unfinished.rename(target)
    finally:
        unfinished.unlink(missing_ok=True)
