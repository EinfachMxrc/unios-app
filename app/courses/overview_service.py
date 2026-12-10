# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules for what is next in a course and how far its tasks are."""

from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from urllib.parse import urljoin

from app.assignments.progress import Choice, confirmed, effective
from app.assignments.service import PROPERTY_STATUS
from app.config import Settings
from app.courses.matching import CourseMatcher
from app.courses.overview_repository import CourseOverviewRepository
from app.db.models import Assignment, AssignmentSubmission, CourseGradeItem
from app.files.sidecars import safe_external_url
from app.submissions.service import submission_evidence
from app.timeutil import as_utc

HANDED_IN = frozenset({"submitted", "graded"})
NOT_HANDED_IN = frozenset({"none", "draft"})
# Moodle's calendar lists due dates, not lectures; the tasks already show those.
DEADLINE_EVENT_SOURCES = frozenset({"moodle"})


def _utc(value: datetime | None) -> datetime | None:
    return as_utc(value) if value else None


def task_state(assignment: Assignment, submission: AssignmentSubmission | None,
               personal: str | None, now: datetime) -> str:
    if assignment.removed_upstream:
        return "removed"
    status = submission.status if submission else None
    if personal == "done" or (personal is None and status in HANDED_IN):
        return "done"
    due = _utc((submission.extension_at if submission else None) or assignment.due_at)
    if due is None or due >= now:
        return "open"
    # Only a clear answer from Moodle may call something overdue.
    if status in NOT_HANDED_IN and assignment.delivery != "in_person":
        return "overdue"
    return "past"


def progress(states: list[str]) -> dict[str, int]:
    counted = [state for state in states if state != "removed"]
    return {"total": len(counted), **{state: counted.count(state)
                                      for state in ("done", "open", "overdue", "past")}}


class CourseOverviewService:
    def __init__(self, repository: CourseOverviewRepository, settings: Settings,
                 clock: Callable[[], datetime] = lambda: datetime.now(UTC)):
        self.repository = repository
        self.settings = settings
        self.clock = clock

    def courses(self, include_inactive: bool) -> dict:
        now = self.clock()
        with self.repository.snapshot() as session:
            everything = self.repository.courses(session)
            semesters = self.repository.semesters(session)
            shown = [course for course in everything if include_inactive or course.is_active]
            ids = [course.id for course in shown]
            matcher = CourseMatcher(everything, {item.id for item in semesters if item.is_current})
            events = self._next_events(session, matcher, now)
            exams = self._next_exams(self.repository.exams(session), matcher, now)
            assignments = self.repository.assignments(session, ids)
            submissions = self.repository.submissions(session, ids)
            personal = self._personal_states(session, assignments, submissions)
            states: dict[int, list[str]] = defaultdict(list)
            for item in assignments:
                states[item.course_id].append(
                    task_state(item, submissions.get(item.id), personal.get(item.id), now))
            return {
                "courses": [{**self._columns(course), "next_event": events.get(course.id),
                             "next_exam": exams.get(course.id), "progress": progress(states[course.id])}
                            for course in shown],
                "semesters": [self._columns(item) for item in semesters],
            }

    def course(self, course_id: int) -> dict:
        now = self.clock()
        with self.repository.snapshot() as session:
            course = self.repository.course(session, course_id)
            if course is None:
                raise LookupError("Kurs nicht gefunden")
            current = {item.id for item in self.repository.semesters(session) if item.is_current}
            matcher = CourseMatcher(self.repository.courses(session), current)
            exams = self.repository.exams(session)
            assignments = self.repository.assignments(session, [course_id])
            submissions = self.repository.submissions(session, [course_id])
            personal = self._personal_states(session, assignments, submissions)
            attachments = self._attachments(session, course_id)
            items = self.repository.grade_items(session, course_id)
            lines = {item.assignment_id: item for item in items if item.assignment_id}
            tasks = [self._task(item, submissions.get(item.id), personal.get(item.id),
                                lines.get(item.id), attachments.get(item.id, []), now)
                     for item in assignments]
            total = next((item for item in items if item.item_type == "course"), None)
            own_exams = [exam.id for exam in exams
                         if (exam.course_id or matcher.match(exam.title)) == course_id]
            checked = [_utc(item.checked_at) for item in items]
            return {
                "course_id": course_id,
                "moodle_url": self._moodle_url(course, "course/view.php"),
                "moodle_grades_url": self._moodle_url(course, "grade/report/user/index.php"),
                "next_event": self._next_events(session, matcher, now).get(course_id),
                "next_exam": self._next_exams(exams, matcher, now).get(course_id),
                "progress": progress([item["state"] for item in tasks]),
                "assignments": tasks,
                "course_grade": self._grade(total) if total else None,
                # Category lines only repeat their members; the total has its own place.
                "grade_items": [self._grade(item) for item in items
                                if item.item_type not in {"course", "category"}],
                "exam_grades": [{"title": exam.title, "value": grade.value, "checked_at": _utc(grade.checked_at)}
                                for exam, grade in self.repository.exam_grades(session, own_exams)],
                "grades_checked_at": max((value for value in checked if value), default=None),
                "posts": [{**self._columns(item), "url": safe_external_url(item.url),
                           "created_at": _utc(item.created_at)}
                          for item in self.repository.announcements(session, course_id)],
            }

    def _personal_states(self, session, assignments, submissions) -> dict[int, str]:
        ids = [item.id for item in assignments]
        result = self.repository.workflow(session, ids)
        choices = self.repository.progress_choices(session, ids)
        for assignment_id in ids:
            row = choices.get(assignment_id)
            observation = submission_evidence(self.settings, assignment_id, submissions.get(assignment_id))
            if row is not None or observation is not None:
                choice = Choice(row.status, row.evidence) if row is not None else None
                status, origin = effective(choice, confirmed(observation.status if observation else None))
                if origin != "default":
                    result[assignment_id] = PROPERTY_STATUS[status]
        return result

    @staticmethod
    def _columns(row) -> dict:
        return {column.name: getattr(row, column.name) for column in row.__table__.columns}

    def _next_events(self, session, matcher: CourseMatcher, now: datetime) -> dict[int, dict]:
        result: dict[int, dict] = {}
        upcoming = []
        for event in self.repository.events(session):
            if event.source in DEADLINE_EVENT_SOURCES:
                continue
            starts = as_utc(event.starts_at)
            # A lecture that is running right now is still the next one.
            ends = _utc(event.ends_at) or starts + timedelta(minutes=1)
            if ends > now:
                upcoming.append((starts, event, ends))
        for starts, event, _ends in sorted(upcoming, key=lambda entry: entry[0]):
            course_id = event.course_id or matcher.match(event.title)
            if course_id is not None and course_id not in result:
                result[course_id] = {"title": event.title, "starts_at": starts,
                                     "ends_at": _utc(event.ends_at), "url": safe_external_url(event.url)}
        return result

    def _next_exams(self, exams, matcher: CourseMatcher, now: datetime) -> dict[int, dict]:
        today = now.astimezone(self.settings.timezone).date()
        result: dict[int, dict] = {}
        dated = sorted(((as_utc(exam.exam_at), exam) for exam in exams if exam.exam_at), key=lambda entry: entry[0])
        for exam_at, exam in dated:
            # An exam stays "next" for the whole of its day.
            if exam_at.astimezone(self.settings.timezone).date() < today:
                continue
            course_id = exam.course_id or matcher.match(exam.title)
            if course_id is not None and course_id not in result:
                result[course_id] = {"title": exam.title, "exam_at": exam_at}
        return result

    def _attachments(self, session, course_id: int) -> dict[int, list[dict]]:
        result: dict[int, list[dict]] = defaultdict(list)
        for link, resource, version in self.repository.attachments(session, course_id):
            result[link.assignment_id].append({
                "resource_id": resource.id, "name": resource.name,
                "version_id": version.id if version else None, "size": version.size if version else None,
                "mime_type": version.mime_type if version else None,
                "removed_upstream": resource.removed_upstream,
            })
        return result

    def _task(self, item: Assignment, submission: AssignmentSubmission | None, personal: str | None,
              line: CourseGradeItem | None, attachments: list[dict], now: datetime) -> dict:
        grade = submission.grade if submission else None
        feedback = submission.feedback if submission else None
        return {
            "id": item.id, "title": item.title, "url": safe_external_url(item.url),
            "due_at": _utc(item.due_at), "description": item.description, "delivery": item.delivery,
            "removed_upstream": item.removed_upstream,
            "state": task_state(item, submission, personal, now), "personal_status": personal,
            "submission": {"status": submission.status, "submitted_at": _utc(submission.submitted_at),
                           "extension_at": _utc(submission.extension_at),
                           "checked_at": _utc(submission.checked_at)} if submission else None,
            "grade": grade or (line.grade if line else None),
            "feedback": feedback or (line.feedback if line else None),
            "attachments": attachments,
        }

    def _grade(self, item: CourseGradeItem) -> dict:
        return {**self._columns(item), "graded_at": _utc(item.graded_at)}

    def _moodle_url(self, course, page: str) -> str | None:
        base = self.settings.moodle_base_url
        if course.source != "moodle" or not base or not course.source_id.isdigit():
            return None
        return safe_external_url(urljoin(base.rstrip("/") + "/", f"{page}?id={course.source_id}"))
