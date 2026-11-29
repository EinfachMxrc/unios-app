# SPDX-License-Identifier: AGPL-3.0-or-later
"""Which entries can be pinned, and how a pin reads on the pinned page.

A pin stores only the kind and the identifier. Title, course and target page are
read from the entry each time, so renames show up at once. An entry that is in
the trash, archived or hidden for the student's groups keeps its pin but is not
listed; restoring it brings it back.
"""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal, get_args
from uuid import UUID

from pydantic import BaseModel

from app.courses.classification import DOCUMENT_SOURCES
from app.db.models import (
    AssessmentAttempt,
    AssessmentTask,
    Assignment,
    CodingAttempt,
    CodingTask,
    Course,
    Deadline,
    Exam,
    Exercise,
    InboxClip,
    Jot,
    LearningTopic,
    Note,
    Pin,
    Project,
    Resource,
    SmartCollection,
    Task,
    VoiceMemo,
)
from app.files.sidecars import safe_external_url
from app.files.targets import stored_file_page
from app.pins import repository
from app.timeutil import as_utc

PinKind = Literal[
    "course", "resource", "note", "jot", "task", "assignment", "deadline", "exam", "project", "topic",
    "exercise", "assessment_task", "assessment_attempt", "coding_task", "coding_attempt", "collection",
    "voice", "clip",
]
PIN_KINDS: tuple[str, ...] = get_args(PinKind)
TITLE_LIMIT = 200


class PinView(BaseModel):
    kind: PinKind
    id: str
    title: str
    course_id: int | None
    course_name: str | None
    url: str
    due_at: datetime | None = None
    due_on: date | None = None
    done: bool = False
    filename: str | None = None
    pinned_at: datetime


class PinMissing(LookupError):
    pass


@dataclass(frozen=True)
class _Kind:
    model: Any
    title: str
    uuid: bool = False


_KINDS: dict[str, _Kind] = {
    "course": _Kind(Course, "name"),
    "resource": _Kind(Resource, "name"),
    "note": _Kind(Note, "title", uuid=True),
    "jot": _Kind(Jot, "body", uuid=True),
    "task": _Kind(Task, "title", uuid=True),
    "assignment": _Kind(Assignment, "title"),
    "deadline": _Kind(Deadline, "title"),
    "exam": _Kind(Exam, "title"),
    "project": _Kind(Project, "name"),
    "topic": _Kind(LearningTopic, "name"),
    "exercise": _Kind(Exercise, "question"),
    "assessment_task": _Kind(AssessmentTask, "title"),
    "assessment_attempt": _Kind(AssessmentAttempt, "title"),
    "coding_task": _Kind(CodingTask, "title"),
    "coding_attempt": _Kind(CodingAttempt, "title"),
    "collection": _Kind(SmartCollection, "name"),
    "voice": _Kind(VoiceMemo, "title", uuid=True),
    "clip": _Kind(InboxClip, "title", uuid=True),
}


def _key(kind: str, object_id: str) -> int | str | None:
    if _KINDS[kind].uuid:
        try:
            return str(UUID(object_id))
        except ValueError:
            return None
    # The upper bound keeps a long digit string from overflowing the database integer.
    if not object_id.isdecimal() or not 0 < int(object_id) < 2**63:
        return None
    return int(object_id)


def _visible(kind: str, item: Any) -> bool:
    if kind == "resource":
        return item.group_category != "other_group"
    if kind == "project":
        return item.archived_at is None
    if kind == "collection":
        return not item.archived
    return True


def _load(session, kind: str, object_id: str) -> tuple[str, Any] | None:
    """The canonical identifier and entry, or None when there is nothing the student may open."""
    key = _key(kind, object_id)
    if key is None:
        return None
    item = repository.entry(session, _KINDS[kind].model, key)
    if item is None or not _visible(kind, item):
        return None
    return str(key), item


def _course_id(session, kind: str, item: Any) -> int | None:
    if kind == "course":
        return item.id
    if kind == "exercise":
        topic = repository.entry(session, LearningTopic, item.topic_id)
        return None if topic is None else topic.course_id
    return item.course_id


def _resource_target(session, item: Resource) -> tuple[str, str | None]:
    """The page a material opens in, and its file name when UniOS stores a copy."""
    version = repository.latest_version(session, item.id)
    if version is not None:
        filename = version.relative_path.rsplit("/", 1)[-1]
        if page := stored_file_page(version.id, filename, version.mime_type):
            return page, item.name
    course = repository.entry(session, Course, item.course_id)
    if course is not None and course.source in DOCUMENT_SOURCES:
        return f"/university-documents?collection={course.id}", item.name
    if item.kind == "link" and (external := safe_external_url(item.url, allow_http=True)):
        return external, None
    return f"/courses/{item.course_id}#resource-{item.id}", item.name


_PAGES = {
    "note": "/notes?id={id}", "jot": "/jots#jot-{id}", "task": "/deadlines#tasks", "exam": "/grades",
    "project": "/projects/{id}", "topic": "/learning?topic={id}", "exercise": "/learning",
    "assessment_task": "/assessment?task={id}", "assessment_attempt": "/assessment?task={task_id}",
    "coding_task": "/coding?task={id}", "coding_attempt": "/coding?task={task_id}",
    "collection": "/collections?id={id}", "voice": "/voice",
}


def _url(kind: str, item: Any) -> str:
    if kind == "course":
        if item.source in DOCUMENT_SOURCES:
            return f"/university-documents?collection={item.id}"
        return f"/courses/{item.id}"
    if kind == "assignment":
        return f"/courses/{item.course_id}#assignment-{item.id}"
    if kind == "deadline":
        if item.assignment_id and item.course_id:
            return f"/courses/{item.course_id}#assignment-{item.assignment_id}"
        return "/deadlines"
    if kind == "clip":
        external = safe_external_url(item.url, allow_http=True) if item.url else None
        return external or "/inbox"
    return _PAGES[kind].format(id=item.id, task_id=getattr(item, "task_id", None))


def _dates(kind: str, item: Any) -> dict[str, Any]:
    if kind == "task":
        return {"due_on": item.due_on, "done": item.status == "done"}
    column = {"assignment": "due_at", "deadline": "due_at", "exam": "exam_at", "project": "deadline_at"}.get(kind)
    value = getattr(item, column) if column else None
    return {"due_at": as_utc(value)} if value else {}


def _view(session, pin: Pin) -> PinView | None:
    kind = pin.object_type
    if kind not in _KINDS:
        return None  # written by a newer version
    loaded = _load(session, kind, pin.object_id)
    if loaded is None:
        return None
    identifier, item = loaded
    title = getattr(item, _KINDS[kind].title)
    if kind == "course":
        title = item.display_name or title
    values = _dates(kind, item)
    if kind == "resource":
        url, values["filename"] = _resource_target(session, item)
    else:
        url = _url(kind, item)
    return PinView.model_validate({
        **values, "kind": kind, "id": identifier, "title": " ".join(str(title).split())[:TITLE_LIMIT],
        "url": url, "course_id": _course_id(session, kind, item), "course_name": None,
        "pinned_at": as_utc(pin.created_at),
    })


def _named(session, views: list[PinView]) -> list[PinView]:
    names = repository.course_names(session, {view.course_id for view in views if view.course_id})
    return [view.model_copy(update={"course_name": names.get(view.course_id)}) if view.course_id else view
            for view in views]


class PinService:
    def __init__(self, factory):
        self.factory = factory

    def list(self) -> list[PinView]:
        with self.factory() as session:
            views = [_view(session, pin) for pin in repository.newest_first(session)]
            return _named(session, [view for view in views if view is not None])

    def pin(self, kind: PinKind, object_id: str) -> PinView:
        """Pinning twice keeps the first pin and its time."""
        with self.factory() as session:
            loaded = _load(session, kind, object_id)
            if loaded is None:
                raise PinMissing("Eintrag nicht gefunden")
            identifier = loaded[0]
            pin = repository.find(session, kind, identifier) or repository.add(session, kind, identifier)
            view = _view(session, pin)
            if view is None:  # the entry was loaded just above
                raise PinMissing("Eintrag nicht gefunden")
            named = _named(session, [view])[0]
            session.commit()
            return named

    def unpin(self, kind: PinKind, object_id: str) -> None:
        with self.factory() as session:
            key = _key(kind, object_id)
            repository.remove(session, kind, object_id if key is None else str(key))
            session.commit()
