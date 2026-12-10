# SPDX-License-Identifier: AGPL-3.0-or-later

"""Candidate rows for the unified search, one source per kind of entry.

Every source applies the filters before its row limit. Which candidate ranks
higher is decided by the service, not here.
"""

import re
import sqlite3
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import (
    Float,
    Integer,
    String,
    and_,
    bindparam,
    false,
    func,
    or_,
    select,
    text,
)
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.calendar.dedupe import visible_events
from app.config import Settings
from app.courses.classification import teaching_courses
from app.db.models import (
    AnkiCardQueue,
    Announcement,
    AssessmentTask,
    Assignment,
    CodingTask,
    Course,
    CourseScratchpad,
    Deadline,
    Exam,
    Exercise,
    InboxClip,
    Jot,
    LearningTopic,
    MailItem,
    MaterialAnnotation,
    Note,
    ObjectMetadata,
    Project,
    Resource,
    ResourceVersion,
    Semester,
    Task,
)
from app.files.sidecars import safe_external_url
from app.search.folding import fold, searchable

# Instructions between two checks of the time budget while SQLite works.
PROGRESS_STEPS = 2_000
EXCERPT_BEFORE = 60
EXCERPT_LENGTH = 180
TITLE_LENGTH = 160

# Which labelled object type of the metadata layer belongs to which kind of hit.
LABEL_TYPES = {"note": "note", "document": "material", "annotation": "question",
               "assignment": "assignment", "deadline": "deadline", "exam": "exam", "project": "project"}


class BudgetExceeded(RuntimeError):
    """The time budget ran out while a query was running."""


@dataclass(frozen=True)
class Filters:
    course_id: int | None = None
    semester_id: int | None = None
    labels: tuple[str, ...] = ()
    before: date | None = None
    questions: bool = False


@dataclass(frozen=True)
class Terms:
    words: tuple[str, ...] = ()
    all_required: bool = True
    expression: str = ""


@dataclass(frozen=True)
class Candidate:
    kind: str
    key: str
    title: str
    href: str
    excerpt: str | None = None
    course_id: int | None = None
    course_name: str | None = None
    semester_name: str | None = None
    when: datetime | None = None
    when_role: str | None = None
    page: int | None = None
    version_id: int | None = None
    aliases: tuple[str, ...] = ()
    done: bool = False
    removed: bool = False
    other_group: bool = False
    inactive_course: bool = False
    external: bool = False
    # Position inside the full-text ranking of its source; None for title matches.
    body_position: int | None = None


@dataclass(frozen=True)
class FullText:
    """One FTS5 table: how a matching row names its entry and which column gets quoted."""

    table: str
    column: int
    key: str
    key_type: Any = String
    join: str = ""
    page: str = ""

    def matches(self, expression: str) -> Any:
        """Key and rank of every matching row. Passages are cut later, for chosen rows only."""
        columns: dict[str, Any] = {"key": self.key_type, "ref": Integer, "rank": Float}
        page = ""
        if self.page:
            page, columns["page"] = f", {self.page} AS page", Integer
        # Table and column names are fixed in this module; only the expression is a parameter.
        # LIMIT -1 keeps SQLite from flattening the subquery, so bm25() stays valid.
        sql = (f"SELECT {self.key} AS key, {self.table}.rowid AS ref, bm25({self.table}) AS rank{page} "
               f"FROM {self.table} {self.join} WHERE {self.table} MATCH :expression LIMIT -1")
        return text(sql).bindparams(expression=expression).columns(**columns).subquery(f"{self.table}_matches")

    def passages(self, expression: str, refs: list[int]) -> Any:
        sql = (f"SELECT rowid AS ref, snippet({self.table},{self.column},'【','】','…',18) AS excerpt "
               f"FROM {self.table} WHERE {self.table} MATCH :expression AND rowid IN :refs")
        return (text(sql).bindparams(bindparam("refs", refs, expanding=True), expression=expression)
                .columns(ref=Integer, excerpt=String))


@dataclass(frozen=True)
class Source:
    kind: str
    statement: Any
    key: Any
    build: Callable[[Any], Candidate]
    when: Any
    # None: the entry has no title of its own and is only found through its text.
    title: Any = None
    body: Any = None
    fulltext: FullText | None = None
    metadata_key: Any = None
    conditions: tuple[Any, ...] = field(default=())


def _moment(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=UTC)
    return _moment(datetime.fromisoformat(str(value)))


def excerpt_around(body: str | None, words: tuple[str, ...]) -> str | None:
    """A short window of the text around the first typed word."""
    flat = " ".join((body or "").split())
    if not flat:
        return None
    lowered = flat.casefold()
    positions = [found for found in (lowered.find(word.casefold()) for word in words) if found >= 0]
    start = max(0, min(positions) - EXCERPT_BEFORE) if positions else 0
    end = start + EXCERPT_LENGTH
    return ("…" if start else "") + flat[start:end] + ("…" if len(flat) > end else "")


def _first_line(value: str | None) -> str:
    lines = (value or "").strip().splitlines()
    return lines[0][:TITLE_LENGTH] if lines else ""


def _plain_card(value: str | None) -> str:
    return re.sub(r"\{\{c\d+::(.*?)(?:::[^}]*)?\}\}", r"\1", value or "", flags=re.DOTALL)


@contextmanager
def _interruptible() -> Iterator[None]:
    try:
        yield
    except OperationalError as exc:
        if getattr(exc.orig, "sqlite_errorcode", None) == sqlite3.SQLITE_INTERRUPT:
            raise BudgetExceeded from None
        raise


def _course_columns() -> tuple[Any, ...]:
    return (Course.id.label("course_id"), func.coalesce(Course.display_name, Course.name).label("course_name"),
            Semester.name.label("semester_name"), Course.is_active.label("course_active"))


def _context(row: Any) -> dict[str, Any]:
    return {"course_id": row.course_id, "course_name": row.course_name, "semester_name": row.semester_name,
            "inactive_course": row.course_active is False}


def _with_course(statement: Any, condition: Any) -> Any:
    """Every source names its own table with select_from, then reaches the course from there."""
    return statement.outerjoin(Course, condition).outerjoin(Semester, Semester.id == Course.semester_id)


class RankedSearchRepository:
    def __init__(self, factory: Callable[[], Session], settings: Settings | None = None):
        self.factory = factory
        self.settings = settings

    @contextmanager
    def reader(self, expired: Callable[[], bool]) -> Iterator["Reader"]:
        with self.factory() as session:
            connection = session.connection().connection.dbapi_connection
            assert isinstance(connection, sqlite3.Connection)
            connection.create_function("unios_fold", 1, searchable, deterministic=True)
            # SQLite aborts the running statement as soon as the handler returns true.
            connection.set_progress_handler(lambda: 1 if expired() else 0, PROGRESS_STEPS)
            try:
                yield Reader(session, self.settings)
            finally:
                connection.set_progress_handler(None, 0)


class Reader:
    def __init__(self, session: Session, settings: Settings | None):
        self.session = session
        self.settings = settings
        self._done_assignments: set[str] | None = None
        self._sources = {source.kind: source for source in (
            self._course(), self._note(), self._course_note(), self._jot(), self._document(), self._annotation(),
            self._clip(), self._task(), self._assignment(), self._deadline(), self._exam(), self._card(),
            self._project(), self._exercise(), self._coding(), self._assessment(), self._announcement(),
            self._mail())}

    # Queries ---------------------------------------------------------------

    def titles(self, kind: str, terms: Terms, filters: Filters, limit: int) -> list[Candidate]:
        """Entries whose title carries the typed words; without words the newest entries."""
        if kind == "event":
            return self._events(terms, filters, limit)
        source = self._sources[kind]
        if source.title is None and terms.words:
            return []
        statement = self._filtered(source, filters)
        if statement is None:
            return []
        if terms.words:
            folded = func.unios_fold(source.title)
            matches = [folded.contains(fold(word), autoescape=True) for word in terms.words]
            statement = statement.where(and_(*matches) if terms.all_required else or_(*matches))
            whole = fold(" ".join(terms.words))
            statement = statement.order_by(folded.startswith(whole, autoescape=True).desc())
        statement = statement.order_by(source.when.desc(), source.key).limit(limit)
        return [source.build(row) for row in self._rows(statement)]

    def bodies(self, kind: str, terms: Terms, filters: Filters, limit: int) -> list[Candidate]:
        """Entries whose text carries the typed words, best full-text match first."""
        # Calendar entries have a title only.
        if not terms.words or kind == "event":
            return []
        source = self._sources[kind]
        statement = self._filtered(source, filters)
        if statement is None:
            return []
        if source.fulltext is not None:
            return self._indexed(source, source.fulltext, statement, terms.expression, limit)
        if source.body is None:
            return []
        folded = func.unios_fold(source.body)
        matches = [folded.contains(fold(word), autoescape=True) for word in terms.words]
        statement = statement.where(and_(*matches) if terms.all_required else or_(*matches))
        rows = self._rows(statement.order_by(source.when.desc(), source.key).limit(limit))
        return [replace(source.build(row), excerpt=excerpt_around(row.body, terms.words), body_position=position)
                for position, row in enumerate(rows)]

    def _indexed(self, source: Source, index: FullText, statement: Any, expression: str,
                 limit: int) -> list[Candidate]:
        matched = index.matches(expression)
        statement = (statement.join(matched, matched.c.key == source.key)
                     .add_columns(matched.c.ref.label("match_ref")))
        if index.page:
            statement = statement.add_columns(matched.c.page.label("match_page"))
        # A document matches once per page; read more rows and keep each entry's best one.
        wanted = limit * 4 if index.page else limit
        chosen: dict[str, tuple[Candidate, int]] = {}
        for row in self._rows(statement.order_by(matched.c.rank, source.key).limit(wanted)):
            candidate = source.build(row)
            if candidate.key in chosen:
                continue
            if index.page:
                candidate = replace(candidate, page=row.match_page,
                                    href=f"/material/{candidate.version_id}?page={row.match_page}")
            chosen[candidate.key] = (candidate, row.match_ref)
            if len(chosen) >= limit:
                break
        if not chosen:
            return []
        quoted = index.passages(expression, [ref for _, ref in chosen.values()])
        passages = {row.ref: row.excerpt for row in self._rows(quoted)}
        return [replace(candidate, excerpt=passages.get(ref), body_position=position)
                for position, (candidate, ref) in enumerate(chosen.values())]

    def _rows(self, statement: Any) -> list[Any]:
        with _interruptible():
            return list(self.session.execute(statement))

    def _filtered(self, source: Source, filters: Filters) -> Any:
        """The source's statement narrowed by the filters; None if it cannot satisfy them."""
        statement = source.statement
        if source.conditions:
            statement = statement.where(*source.conditions)
        if filters.course_id is not None:
            statement = statement.where(Course.id == filters.course_id)
        if filters.semester_id is not None:
            statement = statement.where(Course.semester_id == filters.semester_id)
        if filters.before is not None:
            statement = statement.where(source.when < filters.before.isoformat())
        if filters.questions:
            open_question = and_(MaterialAnnotation.kind == "question", MaterialAnnotation.resolved.is_(False))
            if source.kind == "annotation":
                statement = statement.where(open_question)
            elif source.kind == "document":
                statement = statement.where(select(MaterialAnnotation.id).where(
                    MaterialAnnotation.resource_id == Resource.id, open_question).correlate(Resource).exists())
            else:
                return None
        if filters.labels:
            ids = self._labelled(source.kind, filters.labels)
            if not ids:
                return None
            column = source.metadata_key
            statement = statement.where(column.in_([int(value) for value in ids if value.isdecimal()]
                                                   if isinstance(column.type, Integer) else ids))
        return statement

    def _labelled(self, kind: str, labels: tuple[str, ...]) -> list[str]:
        object_type = LABEL_TYPES.get(kind)
        if object_type is None:
            return []
        wanted = {label.casefold() for label in labels}
        rows = self.session.execute(select(ObjectMetadata.object_id, ObjectMetadata.tags)
                                    .where(ObjectMetadata.object_type == object_type))
        return [row.object_id for row in rows if wanted <= {tag.casefold() for tag in row.tags or []}]

    def _finished_assignments(self) -> set[str]:
        if self._done_assignments is None:
            self._done_assignments = set(self.session.scalars(select(ObjectMetadata.object_id).where(
                ObjectMetadata.object_type == "assignment", ObjectMetadata.workflow_status == "done")))
        return self._done_assignments

    # Calendar entries come with their own visibility rules, so they are read as a list.
    def _events(self, terms: Terms, filters: Filters, limit: int) -> list[Candidate]:
        if filters.labels or filters.questions:
            return []
        courses = {row.course_id: row for row in self._rows(
            select(*_course_columns(), Course.semester_id).select_from(Course).outerjoin(Semester, Semester.id == Course.semester_id))}
        now = datetime.now(UTC)
        words = [fold(word) for word in terms.words]
        chosen: dict[tuple[str, int | None], tuple[tuple[bool, float], Any]] = {}
        with _interruptible():
            events = visible_events(self.session, self.settings)
        for event in events:
            if words:
                folded = searchable(event.title)
                matches = [word in folded for word in words]
                if not (all(matches) if terms.all_required else any(matches)):
                    continue
            course = courses.get(event.course_id)
            if filters.course_id is not None and event.course_id != filters.course_id:
                continue
            if filters.semester_id is not None and (course is None or course.semester_id != filters.semester_id):
                continue
            starts = _moment(event.starts_at)
            assert starts is not None
            if filters.before is not None and starts.date() >= filters.before:
                continue
            # A weekly lecture is one hit: its next date, otherwise its latest one.
            distance = abs((starts - now).total_seconds())
            rank = (starts < now, distance)
            identity = (event.title.strip().casefold(), course.course_id if course else None)
            if identity not in chosen or rank < chosen[identity][0]:
                chosen[identity] = (rank, event)
        result = []
        for _, event in sorted(chosen.values(), key=lambda item: item[0])[:limit]:
            course = courses.get(event.course_id)
            result.append(Candidate(kind="event", key=str(event.id), title=event.title,
                                    href="/deadlines#timetable", when=_moment(event.starts_at), when_role="starts",
                                    **(_context(course) if course else {})))
        return result

    # Sources ---------------------------------------------------------------

    def _course(self) -> Source:
        title = func.coalesce(Course.display_name, Course.name)
        statement = (select(*_course_columns(), Course.id.label("id"), Course.name.label("full_name"),
                            Course.short_name, Course.last_seen_at)
                     .select_from(Course).outerjoin(Semester, Semester.id == Course.semester_id))

        def build(row: Any) -> Candidate:
            aliases = tuple(value for value in (row.full_name, row.short_name) if value and value != row.course_name)
            return Candidate(kind="course", key=str(row.id), title=row.course_name, href=f"/courses/{row.id}",
                             aliases=aliases, **_context(row))

        everything = title + " " + Course.name + " " + func.coalesce(Course.short_name, "")
        return Source("course", statement, Course.id, build, Course.last_seen_at, title=everything,
                      conditions=(teaching_courses(),))

    def _note(self) -> Source:
        statement = _with_course(select(Note.id, Note.title, Note.updated_at, *_course_columns()).select_from(Note),
                                 Course.id == Note.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="note", key=row.id, title=row.title, href=f"/notes?id={row.id}",
                             when=_moment(row.updated_at), when_role="updated", **_context(row))

        return Source("note", statement, Note.id, build, Note.updated_at, title=Note.title,
                      fulltext=FullText("notes_fts", 2, "note_id"),
                      metadata_key=Note.id, conditions=(Note.deleted_at.is_(None),))

    def _course_note(self) -> Source:
        statement = _with_course(select(CourseScratchpad.course_id.label("id"), CourseScratchpad.body,
                                        CourseScratchpad.updated_at, *_course_columns())
                                 .select_from(CourseScratchpad),
                                 Course.id == CourseScratchpad.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="course_note", key=str(row.id), title=row.course_name or "",
                             href=f"/courses/{row.id}", excerpt=excerpt_around(row.body, ()),
                             when=_moment(row.updated_at), when_role="updated", **_context(row))

        return Source("course_note", statement, CourseScratchpad.course_id, build, CourseScratchpad.updated_at,
                      fulltext=FullText("course_scratchpads_fts", 0, "course_scratchpads_fts.rowid", Integer),
                      conditions=(CourseScratchpad.body != "",))

    def _jot(self) -> Source:
        statement = _with_course(select(Jot.id, Jot.body, Jot.created_at, *_course_columns()).select_from(Jot),
                                 Course.id == Jot.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="jot", key=row.id, title=_first_line(row.body), href=f"/jots#jot-{row.id}",
                             when=_moment(row.created_at), when_role="updated", **_context(row))

        return Source("jot", statement, Jot.id, build, Jot.created_at, title=func.substr(Jot.body, 1, TITLE_LENGTH),
                      fulltext=FullText("jots_fts", 1, "jot_id"), conditions=(Jot.deleted_at.is_(None),))

    def _document(self) -> Source:
        latest = (select(func.max(ResourceVersion.version)).where(ResourceVersion.resource_id == Resource.id)
                  .correlate(Resource).scalar_subquery())
        statement = _with_course(
            select(Resource.id, Resource.name, Resource.removed_upstream, Resource.group_category,
                   ResourceVersion.id.label("version_id"), ResourceVersion.downloaded_at, *_course_columns())
            .select_from(Resource).join(ResourceVersion, and_(ResourceVersion.resource_id == Resource.id, ResourceVersion.version == latest)),
            Course.id == Resource.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="document", key=str(row.id), title=row.name,
                             href=f"/material/{row.version_id}?page=1", version_id=row.version_id, page=1,
                             when=_moment(row.downloaded_at), when_role="updated", removed=row.removed_upstream,
                             other_group=row.group_category == "other_group", **_context(row))

        return Source("document", statement, ResourceVersion.id, build, ResourceVersion.downloaded_at,
                      title=Resource.name, metadata_key=Resource.id,
                      fulltext=FullText("resource_texts_fts", 0, "t.version_id", Integer, page="t.page_number",
                                        join="JOIN resource_texts AS t ON t.id = resource_texts_fts.rowid"))

    def _annotation(self) -> Source:
        statement = _with_course(
            select(MaterialAnnotation.id, MaterialAnnotation.source_version_id, MaterialAnnotation.source_page,
                   MaterialAnnotation.updated_at, MaterialAnnotation.kind, MaterialAnnotation.resolved,
                   Resource.name, Resource.group_category, *_course_columns())
            .select_from(MaterialAnnotation).join(Resource, Resource.id == MaterialAnnotation.resource_id), Course.id == Resource.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="annotation", key=row.id, title=row.name,
                             href=f"/material/{row.source_version_id}#annotation-{row.id}", page=row.source_page,
                             when=_moment(row.updated_at), when_role="updated",
                             done=row.kind == "question" and row.resolved,
                             other_group=row.group_category == "other_group", **_context(row))

        return Source("annotation", statement, MaterialAnnotation.id, build, MaterialAnnotation.updated_at,
                      metadata_key=MaterialAnnotation.id,
                      fulltext=FullText("material_annotations_fts", -1, "a.id", join=(
                          "JOIN material_annotations AS a ON a.rowid = material_annotations_fts.rowid")))

    def _clip(self) -> Source:
        statement = _with_course(select(InboxClip.id, InboxClip.title, InboxClip.created_at, *_course_columns())
                                 .select_from(InboxClip),
                                 Course.id == InboxClip.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="clip", key=row.id, title=row.title, href=f"/inbox#clip-{row.id}",
                             when=_moment(row.created_at), when_role="updated", **_context(row))

        return Source("clip", statement, InboxClip.id, build, InboxClip.created_at, title=InboxClip.title,
                      fulltext=FullText("inbox_clips_fts", 2, "clip_id"), conditions=(InboxClip.filed.is_(True),))

    def _task(self) -> Source:
        statement = _with_course(select(Task.id, Task.title, Task.notes.label("body"), Task.status, Task.due_on,
                                        Task.updated_at, *_course_columns()).select_from(Task),
                                 Course.id == Task.course_id)

        def build(row: Any) -> Candidate:
            due = _moment(row.due_on)
            return Candidate(kind="task", key=row.id, title=row.title, href=f"/deadlines?task={row.id}#tasks",
                             when=due or _moment(row.updated_at), when_role="due" if due else "updated",
                             done=row.status == "done", **_context(row))

        return Source("task", statement, Task.id, build, Task.updated_at, title=Task.title, body=Task.notes,
                      conditions=(Task.deleted_at.is_(None),))

    def _assignment(self) -> Source:
        statement = _with_course(
            select(Assignment.id, Assignment.title, Assignment.description.label("body"), Assignment.due_at,
                   Assignment.removed_upstream, Assignment.last_seen_at, *_course_columns()).select_from(Assignment),
            Course.id == Assignment.course_id)

        def build(row: Any) -> Candidate:
            due = _moment(row.due_at)
            return Candidate(kind="assignment", key=str(row.id), title=row.title,
                             href=f"/courses/{row.course_id}#assignment-{row.id}", when=due,
                             when_role="due" if due else None, removed=row.removed_upstream,
                             done=str(row.id) in self._finished_assignments(), **_context(row))

        return Source("assignment", statement, Assignment.id, build, Assignment.due_at, title=Assignment.title,
                      body=Assignment.description, metadata_key=Assignment.id)

    def _deadline(self) -> Source:
        statement = _with_course(select(Deadline.id, Deadline.title, Deadline.due_at, *_course_columns()).select_from(Deadline),
                                 Course.id == Deadline.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="deadline", key=str(row.id), title=row.title, href="/deadlines#tasks",
                             when=_moment(row.due_at), when_role="due", **_context(row))

        # Deadlines of an assignment are found as that assignment.
        return Source("deadline", statement, Deadline.id, build, Deadline.due_at, title=Deadline.title,
                      metadata_key=Deadline.id,
                      conditions=(Deadline.assignment_id.is_(None), Deadline.removed_upstream.is_(False)))

    def _exam(self) -> Source:
        statement = _with_course(select(Exam.id, Exam.title, Exam.exam_at, *_course_columns()).select_from(Exam),
                                 Course.id == Exam.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="exam", key=str(row.id), title=row.title, href="/deadlines",
                             when=_moment(row.exam_at), when_role="starts" if row.exam_at else None, **_context(row))

        return Source("exam", statement, Exam.id, build, Exam.exam_at, title=Exam.title, metadata_key=Exam.id)

    def _card(self) -> Source:
        front = func.json_extract(AnkiCardQueue.payload, "$.front")
        back = func.json_extract(AnkiCardQueue.payload, "$.back")
        named = func.json_extract(AnkiCardQueue.payload, "$.course")
        by_name = select(func.min(Course.id)).where(Course.name == named).correlate(AnkiCardQueue).scalar_subquery()
        statement = _with_course(
            select(AnkiCardQueue.id, AnkiCardQueue.origin, front.label("front"), back.label("body"), *_course_columns())
            .select_from(AnkiCardQueue).outerjoin(Resource, Resource.id == AnkiCardQueue.resource_id),
            Course.id == func.coalesce(Resource.course_id, by_name))

        def build(row: Any) -> Candidate:
            area = "/study/cards" if row.origin == "manual" else "/anki"
            return Candidate(kind="card", key=str(row.id), title=_first_line(_plain_card(row.front)),
                             href=f"{area}#card-{row.id}", **_context(row))

        return Source("card", statement, AnkiCardQueue.id, build, AnkiCardQueue.id, title=front, body=back,
                      conditions=(AnkiCardQueue.status.in_(("approved", "pushed")),))

    def _project(self) -> Source:
        statement = _with_course(select(Project.id, Project.name, Project.notes.label("body"), Project.updated_at,
                                        *_course_columns()).select_from(Project), Course.id == Project.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="project", key=str(row.id), title=row.name, href=f"/projects/{row.id}",
                             when=_moment(row.updated_at), when_role="updated", **_context(row))

        return Source("project", statement, Project.id, build, Project.updated_at, title=Project.name,
                      body=Project.notes, metadata_key=Project.id, conditions=(Project.archived_at.is_(None),))

    def _exercise(self) -> Source:
        statement = _with_course(
            select(Exercise.id, Exercise.question.label("body"), Exercise.proposal_id, *_course_columns())
            .select_from(Exercise).join(LearningTopic, LearningTopic.id == Exercise.topic_id),
            Course.id == LearningTopic.course_id)

        def build(row: Any) -> Candidate:
            anchor = f"#exercise-{row.proposal_id}" if row.proposal_id else ""
            return Candidate(kind="exercise", key=str(row.id), title=_first_line(row.body),
                             href=f"/exercises{anchor}", **_context(row))

        return Source("exercise", statement, Exercise.id, build, Exercise.id,
                      title=func.substr(Exercise.question, 1, TITLE_LENGTH), body=Exercise.question)

    def _coding(self) -> Source:
        statement = _with_course(select(CodingTask.id, CodingTask.title, CodingTask.learning_goal.label("body"),
                                        CodingTask.updated_at, *_course_columns()).select_from(CodingTask),
                                 Course.id == CodingTask.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="coding_task", key=str(row.id), title=row.title, href=f"/coding?task={row.id}",
                             when=_moment(row.updated_at), when_role="updated", **_context(row))

        return Source("coding_task", statement, CodingTask.id, build, CodingTask.updated_at, title=CodingTask.title,
                      body=CodingTask.learning_goal)

    def _assessment(self) -> Source:
        statement = _with_course(select(AssessmentTask.id, AssessmentTask.title, AssessmentTask.created_at,
                                        *_course_columns()).select_from(AssessmentTask),
                                 Course.id == AssessmentTask.course_id)

        def build(row: Any) -> Candidate:
            return Candidate(kind="assessment_task", key=str(row.id), title=row.title,
                             href=f"/assessment?task={row.id}", when=_moment(row.created_at), when_role="updated",
                             **_context(row))

        return Source("assessment_task", statement, AssessmentTask.id, build, AssessmentTask.created_at,
                      title=AssessmentTask.title, conditions=(AssessmentTask.status == "active",))

    def _announcement(self) -> Source:
        statement = _with_course(
            select(Announcement.id, Announcement.title, Announcement.body, Announcement.url, Announcement.created_at,
                   *_course_columns()).select_from(Announcement), Course.id == Announcement.course_id)

        def build(row: Any) -> Candidate:
            url = safe_external_url(row.url)
            return Candidate(kind="announcement", key=str(row.id), title=row.title,
                             href=url or f"/courses/{row.course_id}", external=url is not None,
                             when=_moment(row.created_at), when_role="updated", **_context(row))

        return Source("announcement", statement, Announcement.id, build, Announcement.created_at,
                      title=Announcement.title, body=Announcement.body)

    def _mail(self) -> Source:
        # Mail items belong to no course, so any course filter excludes them.
        statement = _with_course(select(MailItem.id, MailItem.subject, MailItem.sender.label("body"),
                                        MailItem.received_at, *_course_columns()).select_from(MailItem), false())

        def build(row: Any) -> Candidate:
            return Candidate(kind="mail", key=str(row.id), title=row.subject, href="/mail",
                             when=_moment(row.received_at), when_role="updated")

        return Source("mail", statement, MailItem.id, build, MailItem.received_at, title=MailItem.subject,
                      body=MailItem.sender)
