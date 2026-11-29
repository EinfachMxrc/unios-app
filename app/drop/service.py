# SPDX-License-Identifier: AGPL-3.0-or-later
"""The drop folder: where own files wait, and how new ones are added without overwriting."""

import os
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import BinaryIO

from app.config import Settings
from app.db.models import Resource
from app.files.localpath import resolve_local
from app.files.store import INVALID, WINDOWS_RESERVED

MAX_DROP_SIZE = 512 * 1024 * 1024
MAX_NAME_LENGTH = 150
_CHUNK = 1024 * 1024


class DropFolderUnsafe(RuntimeError):
    pass


class DropTooLarge(ValueError):
    pass


@dataclass(frozen=True)
class DropEntry:
    name: str
    size: int
    modified_ns: int

    @property
    def modified_at(self) -> datetime:
        return datetime.fromtimestamp(self.modified_ns / 1e9, UTC)

    def matches(self, resource: Resource | None) -> bool:
        """Whether exactly this content was imported as that material."""
        return bool(resource and resource.upstream_modified == self.modified_ns
                    and resource.upstream_size == self.size)


def drop_folder(settings: Settings) -> Path:
    folder = settings.data_dir / "drop"
    if folder.is_symlink() or (folder.exists()
                               and not resolve_local(folder).is_relative_to(resolve_local(settings.data_dir))):
        raise DropFolderUnsafe("Drop-Ordner ist kein sicherer Ordner")
    if folder.exists() and not folder.is_dir():
        raise DropFolderUnsafe("Drop-Ordner ist kein Ordner")
    return folder


def drop_entries(settings: Settings) -> list[DropEntry]:
    """The regular, visible files in the folder, by name."""
    folder = drop_folder(settings)
    if not folder.exists():
        return []
    entries: list[DropEntry] = []
    for path in sorted(folder.iterdir(), key=lambda item: item.name.casefold()):
        if path.name.startswith(".") or path.is_symlink() or not path.is_file():
            continue
        try:
            details = path.stat()
        except FileNotFoundError:
            continue
        entries.append(DropEntry(path.name, details.st_size, details.st_mtime_ns))
    return entries


def upload_name(original: str) -> str:
    """The sent file name without any folders and without characters a file system rejects."""
    leaf = PurePosixPath(original.replace("\\", "/")).name
    cleaned = INVALID.sub("_", unicodedata.normalize("NFC", leaf)).strip().strip(".").rstrip(". ")
    if not cleaned:
        return "Datei"
    stem, dot, suffix = cleaned.rpartition(".")
    if dot and len(suffix) <= 12:
        cleaned = f"{stem[:MAX_NAME_LENGTH - len(suffix) - 1].rstrip('. ')}.{suffix}"
    else:
        cleaned = cleaned[:MAX_NAME_LENGTH].rstrip(". ")
    if cleaned.split(".")[0].upper() in WINDOWS_RESERVED:
        cleaned = "_" + cleaned
    return cleaned


def _candidates(name: str):
    yield name
    path = PurePosixPath(name)
    for number in range(2, 1000):
        yield f"{path.stem} ({number}){path.suffix}"


def _create(folder: Path, name: str) -> tuple[Path, int]:
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    for candidate in _candidates(name):
        path = folder / candidate
        try:
            return path, os.open(path, flags, 0o600)
        except FileExistsError:
            continue
    raise DropFolderUnsafe("Zu viele Dateien mit diesem Namen")


def save_upload(settings: Settings, original: str, source: BinaryIO) -> DropEntry:
    """Write one new file into the folder; an existing file of that name stays as it is."""
    folder = drop_folder(settings)
    folder.mkdir(parents=True, exist_ok=True)
    path, descriptor = _create(folder, upload_name(original))
    size = 0
    try:
        with os.fdopen(descriptor, "wb") as target:
            while chunk := source.read(_CHUNK):
                size += len(chunk)
                if size > MAX_DROP_SIZE:
                    raise DropTooLarge("Datei ist größer als 512 MB")
                target.write(chunk)
            target.flush()
            os.fsync(target.fileno())
    except Exception:
        # Only the incomplete file created by this call is removed.
        path.unlink(missing_ok=True)
        raise
    return DropEntry(path.name, size, path.stat().st_mtime_ns)
