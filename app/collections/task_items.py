# SPDX-License-Identifier: AGPL-3.0-or-later

"""Personal tasks as entries of a saved view."""

from collections.abc import Iterable
from datetime import date, datetime, time, timedelta, tzinfo

from app.collections.schema import CollectionConfig, CollectionItem

STATUS_NAMES = {"open": "Offen", "doing": "In Arbeit", "done": "Erledigt"}
WORKFLOW_STATUS = {"open": "open", "working": "doing", "done": "done"}


def _due_matches(task, wanted: str, today: date) -> bool:
    if wanted == "all":
        return True
    if task.status == "done":
        return False
    if task.due_on is None:
        return wanted == "undated"
    if wanted == "overdue":
        return task.due_on < today
    if wanted == "today":
        return task.due_on == today
    return wanted == "week" and today < task.due_on <= today + timedelta(days=7)


def _matches(task, config: CollectionConfig, today: date) -> bool:
    if config.workflow_status and task.status != WORKFLOW_STATUS[config.workflow_status]:
        return False
    if config.tag and config.tag.casefold().lstrip("#") not in [label.casefold() for label in task.labels]:
        return False
    if config.days is not None and (task.due_on is None or task.due_on > today + timedelta(days=config.days)):
        return False
    needle = config.query.strip().casefold()
    if needle and needle not in f"{task.title}\n{task.notes}".casefold():
        return False
    return _due_matches(task, config.task_due, today)


def task_items(rows: Iterable, config: CollectionConfig, today: date, zone: tzinfo) -> list[CollectionItem]:
    items = []
    for task, course in rows:
        if not _matches(task, config, today):
            continue
        due = None if task.due_on is None else datetime.combine(task.due_on, time(12), zone)
        subtitle = "Ohne Datum" if task.due_on is None else f"Fällig am {task.due_on:%d.%m.%Y}"
        items.append(CollectionItem(
            id=task.id, title=task.title, subtitle=subtitle, course_name=course.name if course else None,
            course_id=course.id if course else None, url=f"/deadlines?task={task.id}#tasks", date=due,
            score=None, status=STATUS_NAMES[task.status], tags=list(task.labels), kind="tasks", source="lokal"))
    return items
