# SPDX-License-Identifier: AGPL-3.0-or-later
"""Own files and university documents as one kind of entry.

Own files are what the student added: files waiting in the drop folder, the
materials imported from it (which stay even when the original is removed) and
saved web links. University documents are the materials of the portal
collections.
"""

import unicodedata
from datetime import datetime
from pathlib import PurePath
from typing import Literal
from urllib.parse import quote

from pydantic import BaseModel

from app.config import Settings
from app.courses.classification import DOCUMENT_SOURCES
from app.db.models import Resource, ResourceVersion
from app.drop.service import DropEntry, drop_entries, drop_folder
from app.files.sidecars import safe_external_url
from app.files.targets import stored_file_page
from app.library import repository
from app.material.viewable import IMAGE_TYPES
from app.timeutil import as_utc

HIDDEN_GROUP = "other_group"
LINK_LIMIT = 200
# Larger files show their type icon instead of being loaded just for a thumbnail.
PREVIEW_LIMIT = 6 * 1024 * 1024


class FilePreview(BaseModel):
    kind: Literal["image", "pdf"]
    url: str


class LibraryFile(BaseModel):
    key: str
    type: Literal["file", "link"]
    name: str
    filename: str | None = None
    size: int | None = None
    modified_at: datetime
    course_id: int | None = None
    course_name: str | None = None
    resource_id: int | None = None
    drop_name: str | None = None
    imported: bool = True
    removed_upstream: bool = False
    open_url: str | None = None
    download_url: str | None = None
    url: str | None = None
    clip_id: str | None = None
    clip_revision: int | None = None
    preview: FilePreview | None = None


class OwnFiles(BaseModel):
    folder: str
    files: list[LibraryFile]


class DocumentCollection(BaseModel):
    id: int
    name: str
    count: int


class DocumentPage(BaseModel):
    offset: int
    limit: int
    total: int


class Documents(BaseModel):
    collections: list[DocumentCollection]
    collection_id: int | None
    files: list[LibraryFile]
    page: DocumentPage


class CollectionMissing(LookupError):
    pass


def preview_for(filename: str, mime_type: str | None, size: int, version_id: int) -> dict[str, str] | None:
    if size > PREVIEW_LIMIT:
        return None
    suffix = PurePath(filename).suffix.casefold()
    if suffix in IMAGE_TYPES:
        return {"kind": "image", "url": f"/files/{version_id}"}
    if suffix == ".pdf" and mime_type == "application/pdf":
        return {"kind": "pdf", "url": f"/files/{version_id}/inline"}
    return None


def _material(resource: Resource, version: ResourceVersion | None, courses: dict[int, str]) -> LibraryFile:
    link = resource.kind == "link"
    entry = LibraryFile(
        key=f"resource:{resource.id}", type="link" if link else "file", name=resource.name,
        modified_at=as_utc(version.downloaded_at if version else resource.last_seen_at),
        course_id=resource.course_id, course_name=courses.get(resource.course_id), resource_id=resource.id,
        removed_upstream=resource.removed_upstream,
        url=safe_external_url(resource.url, allow_http=True) if resource.url else None)
    if version is None:
        return entry
    filename = version.relative_path.rsplit("/", 1)[-1]
    return entry.model_copy(update={
        "filename": filename, "size": version.size,
        "open_url": stored_file_page(version.id, filename, version.mime_type),
        "download_url": f"/files/{version.id}",
        "preview": _preview_model(preview_for(filename, version.mime_type, version.size, version.id)),
    })


def _preview_model(value: dict[str, str] | None) -> FilePreview | None:
    return None if value is None else FilePreview.model_validate(value)


def _waiting(entry: DropEntry, known: LibraryFile | None, imported: bool) -> LibraryFile:
    """A file in the drop folder; the imported material behind it adds course and viewer."""
    if known is not None and imported:
        return known.model_copy(update={"drop_name": entry.name, "name": entry.name})
    preview = None
    if PurePath(entry.name).suffix.casefold() in IMAGE_TYPES.keys() - {".svg"} and entry.size <= PREVIEW_LIMIT:
        preview = FilePreview(kind="image", url=f"/api/drop/{quote(entry.name)}/preview")
    changed = LibraryFile(key=f"drop:{entry.name}", type="file", name=entry.name, filename=entry.name,
                          size=entry.size, modified_at=entry.modified_at, drop_name=entry.name, imported=False,
                          preview=preview)
    if known is None:
        return changed
    # Imported before and changed since: it keeps its course and opens the stored version.
    return known.model_copy(update={"drop_name": entry.name, "name": entry.name, "imported": False,
                                    "modified_at": entry.modified_at, "size": entry.size})


def _name_order(name: str) -> str:
    """Umlauts sort beside their vowel, as German readers expect."""
    return unicodedata.normalize("NFKD", name.casefold())


def _matching(rows: list[tuple[Resource, ResourceVersion | None]], query: str,
              by_name: bool) -> list[tuple[Resource, ResourceVersion | None]]:
    """Search and sorting happen here because the database only folds the case of ASCII letters."""
    term = unicodedata.normalize("NFC", query).casefold()
    found = [row for row in rows if term in unicodedata.normalize("NFC", row[0].name).casefold()]
    return sorted(found, key=lambda row: (_name_order(row[0].name), row[0].id)) if by_name else found


class LibraryService:
    def __init__(self, settings: Settings, factory):
        self.settings = settings
        self.factory = factory

    def own(self) -> OwnFiles:
        folder = drop_folder(self.settings)
        with self.factory() as session:
            courses = repository.course_names(session)
            materials = {resource.source_key: (resource, _material(resource, version, courses))
                         for resource, version in repository.manual_materials(session)}
            files: list[LibraryFile] = []
            for entry in drop_entries(self.settings):
                found = materials.pop(entry.name, None)
                if found is None:
                    files.append(_waiting(entry, None, False))
                    continue
                resource, known = found
                files.append(_waiting(entry, known, entry.matches(resource)))
            files.extend(known for _, known in materials.values())
            files.extend(LibraryFile(
                key=f"clip:{clip.id}", type="link", name=clip.title, modified_at=as_utc(clip.created_at),
                course_id=clip.course_id, course_name=courses.get(clip.course_id) if clip.course_id else None,
                url=safe_external_url(clip.url, allow_http=True) if clip.url else None,
                clip_id=clip.id, clip_revision=clip.revision)
                for clip in repository.web_clips(session, LINK_LIMIT))
        files.sort(key=lambda item: item.modified_at, reverse=True)
        return OwnFiles(folder=str(folder), files=files)

    def documents(self, collection_id: int | None, query: str, sort: str, offset: int, limit: int) -> Documents:
        with self.factory() as session:
            found = repository.collections(session, DOCUMENT_SOURCES, HIDDEN_GROUP)
            listed = [DocumentCollection(id=course.id, name=course.display_name or course.name, count=count)
                      for course, count in found]
            if collection_id is None:
                chosen = next((item for item in listed if item.count), listed[0] if listed else None)
            else:
                chosen = next((item for item in listed if item.id == collection_id), None)
                if chosen is None:
                    raise CollectionMissing("Sammlung nicht gefunden")
            files: list[LibraryFile] = []
            total = 0
            if chosen is not None:
                rows = _matching(repository.collection_materials(session, chosen.id, HIDDEN_GROUP),
                                 query.strip(), sort == "name")
                total = len(rows)
                names = {chosen.id: chosen.name}
                files = [_material(resource, version, names) for resource, version in rows[offset:offset + limit]]
        return Documents(collections=listed, collection_id=chosen.id if chosen else None, files=files,
                         page=DocumentPage(offset=offset, limit=limit, total=total))
