# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules for exams: the timeline, study status, linked decks and planned study blocks.

An exam either comes from the university portal (its title and date follow the
portal) or was entered by hand (everything can be changed, and it can be
archived). Study status, course, room, decks and blocks always belong to the
student.
"""

from datetime import UTC, date, datetime, timedelta
from typing import Literal, cast

from pydantic import BaseModel

from app.config import Settings
from app.db.models import Exam, utc_now
from app.exams.repository import ExamRepository, ExamRows
from app.grades.calculation import decimal_text
from app.timeutil import as_utc

ExamStatus = Literal["upcoming", "learning", "done"]
ExamSource = Literal["manual", "primuss", "imported"]
MANUAL_PREFIX = "manual:"
MAX_DECKS = 20


class ExamMissing(LookupError):
    pass


class ExamConflict(RuntimeError):
    pass


class ExamLocked(PermissionError):
    pass


class RegistrationView(BaseModel):
    status: str
    checked_at: datetime
    proof_id: str | None


class ExamDeckView(BaseModel):
    deck_id: int
    name: str


class ExamBlockView(BaseModel):
    id: int
    topic_id: int
    topic: str
    starts_at: datetime
    duration_minutes: int
    status: Literal["proposed", "accepted"]


class ExamView(BaseModel):
    id: int
    title: str
    course_id: int | None
    course_name: str | None
    exam_at: datetime | None
    location: str | None
    status: ExamStatus
    source: ExamSource
    days_until: int | None
    """Calendar days in the student's time zone; negative once the exam lies behind."""
    is_past: bool
    revision: int
    archived_at: datetime | None
    registration: RegistrationView | None
    decks: list[ExamDeckView]
    blocks: list[ExamBlockView]
    grade: str | None
    grade_module_id: int | None


class ExamsView(BaseModel):
    exams: list[ExamView]
    next_exam_id: int | None
    today: date


def exam_source(source_key: str) -> ExamSource:
    if source_key.startswith(MANUAL_PREFIX):
        return "manual"
    return "primuss" if source_key.startswith("primuss:") else "imported"


def _title(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Die Prüfung braucht einen Titel")
    return cleaned


def _location(value: str | None) -> str | None:
    cleaned = " ".join((value or "").split())
    return cleaned or None


def _moment(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        raise ValueError("Der Termin braucht eine Zeitzone")
    # SQLite drops the offset on write, so every instant is stored in UTC.
    return value.astimezone(UTC)


def _proof_id(path: str | None) -> str | None:
    prefix = "portal-proofs/primuss/"
    if not path or not path.startswith(prefix):
        return None
    return path.removeprefix(prefix).removesuffix(".png")


class ExamService:
    def __init__(self, repository: ExamRepository, settings: Settings, clock=utc_now):
        self.repository = repository
        self.settings = settings
        self.clock = clock

    def _today(self) -> date:
        return self.clock().astimezone(self.settings.timezone).date()

    def _days_until(self, exam_at: datetime | None, today: date) -> int | None:
        if exam_at is None:
            return None
        return (as_utc(exam_at).astimezone(self.settings.timezone).date() - today).days

    def _views(self, rows: ExamRows, today: date) -> list[ExamView]:
        views = []
        for exam, course in rows.exams:
            days = self._days_until(exam.exam_at, today)
            registration = rows.registrations.get(exam.id)
            module_id, grade = rows.grades.get(exam.id, (None, None))
            views.append(ExamView(
                id=exam.id, title=exam.title, course_id=exam.course_id,
                course_name=None if course is None else course.display_name or course.name,
                exam_at=None if exam.exam_at is None else as_utc(exam.exam_at),
                location=exam.location, status=cast(ExamStatus, exam.status),
                source=exam_source(exam.source_key), days_until=days,
                is_past=days is not None and days < 0, revision=exam.revision,
                archived_at=None if exam.archived_at is None else as_utc(exam.archived_at),
                registration=None if registration is None else RegistrationView(
                    status=registration.status, checked_at=as_utc(registration.checked_at),
                    proof_id=_proof_id(registration.screenshot_path)),
                decks=[ExamDeckView(deck_id=deck.deck_id, name=deck.name)
                       for deck in rows.decks.get(exam.id, [])],
                blocks=[ExamBlockView.model_validate({
                    "id": block.id, "topic_id": block.topic_id, "topic": topic,
                    "starts_at": as_utc(block.starts_at), "duration_minutes": block.duration_minutes,
                    "status": block.status,
                }) for block, topic in rows.blocks.get(exam.id, [])],
                grade=None if grade is None else decimal_text(grade), grade_module_id=module_id,
            ))
        return views

    def overview(self, include_archived: bool = False) -> ExamsView:
        today = self._today()
        views = self._views(self.repository.rows(include_archived), today)
        upcoming = [view for view in views
                    if view.archived_at is None and view.status != "done"
                    and view.days_until is not None and view.days_until >= 0]
        upcoming.sort(key=lambda view: (view.exam_at, view.id))
        return ExamsView(exams=views, next_exam_id=upcoming[0].id if upcoming else None, today=today)

    def view(self, exam_id: int) -> ExamView:
        rows = self.repository.rows(include_archived=True, exam_id=exam_id)
        if not rows.exams:
            raise ExamMissing("Prüfung nicht gefunden")
        return self._views(rows, self._today())[0]

    def _check_course(self, course_id: int | None) -> None:
        if course_id is not None and not self.repository.course_exists(course_id):
            raise ValueError("Kurs nicht gefunden")

    def _current(self, exam_id: int) -> Exam:
        exam = self.repository.find(exam_id)
        if exam is None:
            raise ExamMissing("Prüfung nicht gefunden")
        return exam

    def _active(self, exam_id: int) -> Exam:
        exam = self._current(exam_id)
        if exam.archived_at is not None:
            raise ExamMissing("Prüfung ist archiviert")
        return exam

    def create(self, request_id: str, title: str, exam_at: datetime | None, course_id: int | None,
               location: str | None, status: ExamStatus) -> ExamView:
        cleaned, moment, place = _title(title), _moment(exam_at), _location(location)
        key = MANUAL_PREFIX + request_id
        existing = self.repository.find_by_key(key)
        if existing is not None:
            # A retried request is fine; the same id with other content is not.
            same = (existing.archived_at is None and existing.title == cleaned
                    and existing.course_id == course_id
                    and (None if existing.exam_at is None else as_utc(existing.exam_at)) == moment)
            if same:
                return self.view(existing.id)
            raise ExamConflict("Diese Prüfung gibt es bereits")
        self._check_course(course_id)
        return self.view(self.repository.add(Exam(
            source_key=key, title=cleaned, exam_at=moment, course_id=course_id, location=place,
            status=status, revision=1)))

    def change(self, exam_id: int, expected_revision: int, changes: dict) -> ExamView:
        """``changes`` holds only the fields the caller sent, so ``exam_at: None`` clears the date."""
        exam = self._active(exam_id)
        values = dict(changes)
        if exam_source(exam.source_key) != "manual" and {"title", "exam_at"} & values.keys():
            raise ExamLocked("Titel und Termin dieser Prüfung kommen aus dem Hochschulportal")
        if "title" in values:
            if values["title"] is None:
                raise ValueError("Die Prüfung braucht einen Titel")
            values["title"] = _title(values["title"])
        if "exam_at" in values:
            values["exam_at"] = _moment(values["exam_at"])
        if "location" in values:
            values["location"] = _location(values["location"])
        if "status" in values and values["status"] is None:
            raise ValueError("Der Status fehlt")
        if "course_id" in values:
            self._check_course(values["course_id"])
        if values and not self.repository.update(exam_id, expected_revision, values):
            raise ExamConflict("Die Prüfung wurde zwischenzeitlich geändert")
        return self.view(exam_id)

    def set_archived(self, exam_id: int, expected_revision: int, archived: bool) -> ExamView:
        exam = self._current(exam_id)
        if exam_source(exam.source_key) != "manual":
            raise ExamLocked("Prüfungen aus dem Hochschulportal bleiben erhalten")
        if (exam.archived_at is not None) == archived:
            raise ExamConflict("Die Prüfung hat diesen Stand bereits")
        if not self.repository.update(exam_id, expected_revision,
                                      {"archived_at": self.clock() if archived else None}):
            raise ExamConflict("Die Prüfung wurde zwischenzeitlich geändert")
        return self.view(exam_id)

    def set_decks(self, exam_id: int, expected_revision: int, decks: list[tuple[int, str]]) -> ExamView:
        self._active(exam_id)
        unique = {deck_id: _title(name) for deck_id, name in decks}
        if len(unique) > MAX_DECKS:
            raise ValueError("Zu viele Stapel für eine Prüfung")
        if not self.repository.replace_decks(exam_id, expected_revision, list(unique.items())):
            raise ExamConflict("Die Prüfung wurde zwischenzeitlich geändert")
        return self.view(exam_id)

    def plan_block(self, exam_id: int, topic_id: int, starts_at: datetime, duration_minutes: int) -> ExamView:
        exam = self._active(exam_id)
        if exam.course_id is None:
            raise ValueError("Ordne der Prüfung zuerst einen Kurs zu")
        if self.repository.topic_course(topic_id) != exam.course_id:
            raise ValueError("Das Thema gehört nicht zum Kurs der Prüfung")
        moment = _moment(starts_at)
        assert moment is not None
        now = self.clock()
        if moment < now - timedelta(minutes=5):
            raise ValueError("Der Lernblock liegt in der Vergangenheit")
        if exam.exam_at is not None and moment + timedelta(minutes=duration_minutes) > as_utc(exam.exam_at):
            raise ValueError("Der Lernblock muss vor der Prüfung enden")
        existing = self.repository.block_for_topic(exam_id, topic_id)
        if existing is not None and existing.status == "accepted" and as_utc(existing.starts_at) != moment:
            raise ExamConflict("Für dieses Thema ist schon ein Lernblock geplant. Entferne ihn zuerst.")
        self.repository.save_block(exam_id, topic_id, moment, duration_minutes, now)
        return self.view(exam_id)

    def remove_block(self, exam_id: int, block_id: int) -> ExamView:
        self._active(exam_id)
        if not self.repository.remove_block(exam_id, block_id):
            raise ExamMissing("Lernblock nicht gefunden")
        return self.view(exam_id)
