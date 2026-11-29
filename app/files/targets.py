# SPDX-License-Identifier: AGPL-3.0-or-later
"""Where a stored file opens inside UniOS. Mirrors ``openHref`` in frontend/src/lib/materialView.ts."""

from pathlib import PurePath

from app.material.viewable import view_for

_READER_SUFFIXES = {".pdf", ".txt", ".ppt", ".pptx", ".doc", ".docx"}
_PAGE_TYPES = {"text/html", "text/markdown"}
_PAGE_SUFFIXES = {".html", ".htm", ".md", ".markdown"}


def stored_file_page(version_id: int, filename: str, mime_type: str | None) -> str | None:
    """The page that shows this file version, or None when only downloading makes sense."""
    suffix = PurePath(filename).suffix.casefold()
    reader = mime_type == "application/pdf" or suffix in _READER_SUFFIXES
    if view_for(filename) is not None or (not reader and (mime_type in _PAGE_TYPES or suffix in _PAGE_SUFFIXES)):
        return f"/document/{version_id}"
    return f"/material/{version_id}" if reader else None
