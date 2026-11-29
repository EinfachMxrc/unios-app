# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sort deadlines into the groups a student plans with, in campus time."""

from datetime import UTC, date, datetime, timedelta
from typing import Literal, NamedTuple, get_args

from pydantic import BaseModel

from app.assignments.progress import (
    HANDED_IN,
    Choice,
    ProgressOrigin,
    confirmed,
    effective,
)
from app.config import Settings
from app.deadlines.repository import DeadlineRows
from app.submissions.service import submission_evidence
from app.timeutil import as_utc

GroupId = Literal["overdue", "today", "this_week", "next_week", "later", "no_date", "done"]
ItemStatus = Literal["not_started", "in_progress", "submitted", "graded", "done"]
DONE_STATUSES = HANDED_IN | {"done"}
# Finished work only accumulates; the list shows the most recent part and the true total.
DONE_LIMIT = 100
# A deadline without an assignment only knows the three-step personal property.
PLAIN_STATUS: dict[str, ItemStatus] = {"working": "in_progress", "done": "done"}


class DeadlineItem(BaseModel):
    key: str
    title: str
    due_at: datetime | None
    course_id: int | None
    course_name: str | None
    assignment_id: int | None
    deadline_id: int | None
    url: str | None
    status: ItemStatus
    origin: ProgressOrigin | None
    # The source names a date that the student still has to confirm.
    needs_confirmation: bool = False


class DeadlineGroup(BaseModel):
    id: GroupId
    total: int
    items: list[DeadlineItem]


class DeadlineOverview(BaseModel):
    groups: list[DeadlineGroup]


class _State(NamedTuple):
    status: ItemStatus
    origin: ProgressOrigin | None


def group_of(status: ItemStatus, due_at: datetime | None, now: datetime, zone) -> GroupId:
    """Weeks run Monday to Sunday; a passed time is overdue even on the same day."""
    if status in DONE_STATUSES:
        return "done"
    if due_at is None:
        return "no_date"
    if due_at < now:
        return "overdue"
    today: date = now.astimezone(zone).date()
    day = due_at.astimezone(zone).date()
    if day == today:
        return "today"
    sunday = today + timedelta(days=6 - today.weekday())
    if day <= sunday:
        return "this_week"
    return "next_week" if day <= sunday + timedelta(days=7) else "later"


class DeadlineOverviewService:
    def __init__(self, repository, settings: Settings, clock=None):
        self.repository = repository
        self.settings = settings
        self.clock = clock or (lambda: datetime.now(UTC))

    def overview(self) -> DeadlineOverview:
        now = self.clock()
        groups: dict[GroupId, list[DeadlineItem]] = {key: [] for key in get_args(GroupId)}
        for item in self._items(self.repository.rows()):
            groups[group_of(item.status, item.due_at, now, self.settings.timezone)].append(item)
        for key, items in groups.items():
            items.sort(key=lambda item: (item.due_at or now, item.title.casefold(), item.key))
            # What slipped most recently, or was finished last, is what one looks for first.
            if key in {"overdue", "done"}:
                items.reverse()
        return DeadlineOverview(groups=[
            DeadlineGroup(id=key, total=len(items), items=items[:DONE_LIMIT] if key == "done" else items)
            for key, items in groups.items()])

    def finished_deadline_ids(self) -> set[int]:
        """Deadlines that need no more attention, for overviews that only show open work."""
        return {item.deadline_id for item in self._items(self.repository.rows())
                if item.deadline_id is not None and item.status in DONE_STATUSES}

    def _assignment_state(self, rows: DeadlineRows, assignment_id: int) -> _State:
        row = rows.progress.get(assignment_id)
        check = submission_evidence(self.settings, assignment_id, rows.submissions.get(assignment_id))
        status, origin = effective(Choice(row.status, row.evidence) if row else None,
                                   confirmed(check.status if check else None))
        return _State(status, origin)

    def _items(self, rows: DeadlineRows) -> list[DeadlineItem]:
        def course_name(course_id: int | None) -> str | None:
            course = rows.courses.get(course_id) if course_id is not None else None
            return course.name if course else None

        states = {key: self._assignment_state(rows, key) for key in rows.assignments}
        items: list[DeadlineItem] = []
        listed: set[int] = set()
        dated: set[int] = set()
        for deadline in rows.deadlines:
            assignment = rows.assignments.get(deadline.assignment_id) if deadline.assignment_id else None
            if assignment is not None:
                dated.add(assignment.id)
            if deadline.removed_upstream:
                continue
            if assignment is not None:
                listed.add(assignment.id)
                state = states[assignment.id]
            else:
                state = _State(PLAIN_STATUS.get(rows.deadline_states.get(str(deadline.id), ""), "not_started"), None)
            course_id = deadline.course_id or (assignment.course_id if assignment else None)
            items.append(DeadlineItem(
                key=f"deadline:{deadline.id}", title=deadline.title, due_at=as_utc(deadline.due_at),
                course_id=course_id, course_name=course_name(course_id),
                assignment_id=assignment.id if assignment else None, deadline_id=deadline.id,
                url=deadline.url or (assignment.url if assignment else None),
                status=state.status, origin=state.origin))
        for assignment in rows.assignments.values():
            if assignment.removed_upstream or assignment.id in listed:
                continue
            if assignment.due_at is None:
                course = rows.courses.get(assignment.course_id)
                if course is None or not course.is_active:
                    continue
            elif assignment.id in dated:
                # Its deadline was withdrawn at the source.
                continue
            state = states[assignment.id]
            items.append(DeadlineItem(
                key=f"assignment:{assignment.id}", title=assignment.title,
                due_at=as_utc(assignment.due_at) if assignment.due_at else None,
                course_id=assignment.course_id, course_name=course_name(assignment.course_id),
                assignment_id=assignment.id, deadline_id=None, url=assignment.url,
                status=state.status, origin=state.origin,
                needs_confirmation=assignment.due_at is None and bool(assignment.due_note)))
        return items
