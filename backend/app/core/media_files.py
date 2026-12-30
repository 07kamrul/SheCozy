"""Serves the uploaded images at /media, except folders that were closed."""

import os
from pathlib import Path

from fastapi.staticfiles import StaticFiles

CLOSED_MARKER = ".closed"


class MediaFiles(StaticFiles):
    """Nothing in a folder that holds a ".closed" file is served, whatever is copied into it later.

    scripts.remove_copied_images closes the folder for images that were copied from another shop.
    """

    def lookup_path(self, path: str) -> tuple[str, os.stat_result | None]:
        full_path, found = super().lookup_path(path)
        if found and self._is_closed(Path(full_path)):
            return "", None  # answered like a file that does not exist
        return full_path, found

    def _is_closed(self, file: Path) -> bool:
        roots = [Path(directory).resolve() for directory in self.all_directories]
        folders = [folder for folder in file.parents if any(folder.is_relative_to(root) for root in roots)]
        return any((folder / CLOSED_MARKER).exists() for folder in folders)
