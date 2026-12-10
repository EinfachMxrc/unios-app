# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules for personal tasks: repeatable creation, revision-safe edits, subtasks and order."""

import builtins
from collections.abc import Iterable
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.db.models import Task, utc_now
from app.tasks.repository import TaskRepository

TaskStatus = Literal["open", "doing", "done"]
DONE_LIMIT = 100
MAX_LABELS = 10
MAX_LABEL_LENGTH = 40


class TaskMissing(LookupError):
    pass


class TaskConflict(RuntimeError):
    pass


class TaskView(BaseModel):
    id: str
    title: str
    notes: str
    status: TaskStatus
    due_on: date | None
    course_id: int | None
    course_name: str | None
    parent_id: str | None
    position: int
    labels: list[str]
    subtask_total: int
    subtask_done: int
    revision: int
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None


class NewTask(BaseModel):
    id: str
    title: str
    notes: str = ""
    due_on: date | None = None
    course_id: int | None = None
    parent_id: str | None = None
    labels: list[str] = Field(default_factory=list)


def _view(task: Task, course_name: str | None, subtasks: Iterable[str] = ()) -> TaskView:
    statuses = list(subtasks)
    return TaskView.model_validate({
        "id": task.id, "title": task.title, "notes": task.notes, "status": task.status,
        "due_on": task.due_on, "course_id": task.course_id, "course_name": course_name,
        "parent_id": task.parent_id, "position": task.position, "labels": task.labels,
        "subtask_total": len(statuses), "subtask_done": statuses.count("done"),
        "revision": task.revision, "created_at": task.created_at, "updated_at": task.updated_at,
        "completed_at": task.completed_at,
    })


def _title(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Die Aufgabe braucht einen Titel")
    return cleaned


def _labels(values: list[str]) -> list[str]:
    """Trimmed, without a leading ``#``, and each label once regardless of case."""
    found: dict[str, str] = {}
    for value in values:
        cleaned = " ".join(value.split()).lstrip("#").strip()
        if len(cleaned) > MAX_LABEL_LENGTH:
            raise ValueError(f"Ein Label darf höchstens {MAX_LABEL_LENGTH} Zeichen haben")
        if cleaned:
            found.setdefault(cleaned.casefold(), cleaned)
    if len(found) > MAX_LABELS:
        raise ValueError(f"Höchstens {MAX_LABELS} Labels je Aufgabe")
    return list(found.values())


class TaskService:
    def __init__(self, repository: TaskRepository):
        self.repository = repository

    def list(self) -> list[TaskView]:
        rows = self.repository.listing(DONE_LIMIT)
        subtasks: dict[str, list[str]] = {}
        for task, _ in rows:
            if task.parent_id is not None:
                subtasks.setdefault(task.parent_id, []).append(task.status)
        return [_view(task, name, subtasks.get(task.id, ())) for task, name in rows]

    def read(self, task_id: str) -> TaskView:
        return self._current(task_id)

    def create(self, new: NewTask) -> TaskView:
        cleaned = _title(new.title)
        labels = _labels(new.labels)
        existing = self.repository.find(new.id)
        if existing is not None:
            # A retried request is fine; the same id with other content is not.
            task = existing[0]
            # A subtask sent without a course inherited its parent's.
            same_course = new.course_id == task.course_id or (new.course_id is None and new.parent_id is not None)
            if (task.deleted_at is None and same_course
                    and (task.title, task.due_on, task.parent_id, task.labels)
                    == (cleaned, new.due_on, new.parent_id, labels)):
                return self._current(new.id)
            raise TaskConflict("Diese Aufgabe gibt es bereits")
        course_id = new.course_id
        if new.parent_id is not None:
            parent = self._parent(new.parent_id)
            course_id = parent.course_id if course_id is None else course_id
        self._check_course(course_id)
        now = utc_now()
        self.repository.add(Task(id=new.id, title=cleaned, notes=new.notes, status="open", due_on=new.due_on,
                                 course_id=course_id, parent_id=new.parent_id, labels=labels, revision=1,
                                 created_at=now, updated_at=now))
        return self._current(new.id)

    def change(self, task_id: str, expected_revision: int, changes: dict) -> TaskView:
        """``changes`` holds only the fields the caller sent, so ``due_on: None`` clears the date."""
        before = self._current(task_id)
        values = dict(changes)
        for required in ("title", "notes", "status", "labels"):
            if required in values and values[required] is None:
                raise ValueError("Dieses Feld darf nicht leer sein")
        if "title" in values:
            values["title"] = _title(values["title"])
        if "labels" in values:
            values["labels"] = _labels(values["labels"])
        if "course_id" in values:
            self._check_course(values["course_id"])
        return self._save(before, expected_revision, values)

    def move(self, task_id: str, expected_revision: int, before_id: str | None,
             status: TaskStatus | None) -> TaskView:
        """Place a task in front of ``before_id`` (or at the end), optionally with a new status."""
        task = self._current(task_id)
        order = [item for item in self.repository.sibling_ids(task.parent_id) if item != task_id]
        if before_id is None:
            order.append(task_id)
        elif before_id in order:
            order.insert(order.index(before_id), task_id)
        else:
            raise ValueError("Diese Aufgabe lässt sich dort nicht einordnen")
        values: dict = {} if status is None else {"status": status}
        return self._save(task, expected_revision, values, order)

    def _save(self, before: TaskView, expected_revision: int, values: dict,
              order: builtins.list[str] | None = None) -> TaskView:
        now = utc_now()
        if "status" in values and values["status"] != before.status:
            values["completed_at"] = now if values["status"] == "done" else None
        if not self.repository.update(before.id, expected_revision, {**values, "updated_at": now}, order):
            raise TaskConflict("Die Aufgabe wurde inzwischen geändert")
        return self._current(before.id)

    def _parent(self, parent_id: str) -> Task:
        found = self.repository.find(parent_id)
        if found is None or found[0].deleted_at is not None:
            raise ValueError("Die übergeordnete Aufgabe gibt es nicht")
        if found[0].parent_id is not None:
            raise ValueError("Eine Unteraufgabe kann keine eigenen Unteraufgaben haben")
        return found[0]

    def _check_course(self, course_id: int | None) -> None:
        if course_id is not None and not self.repository.course_exists(course_id):
            raise ValueError("Kurs nicht gefunden")

    def _current(self, task_id: str) -> TaskView:
        found = self.repository.find(task_id)
        if found is None or found[0].deleted_at is not None:
            raise TaskMissing("Aufgabe nicht gefunden")
        return _view(*found, self.repository.subtask_statuses(task_id))
