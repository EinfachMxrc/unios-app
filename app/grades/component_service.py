# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules for graded parts of a module: weights in percent, grades, versioned changes.

Parts are the student's own bookkeeping, so they may be added to portal modules
too. Nothing is erased: removing a part archives it, and every change keeps the
previous values in its history.
"""

from decimal import Decimal

from app.db.models import GradeComponent, utc_now
from app.grades.calculation import hundredths
from app.grades.component_repository import ComponentRepository

MAX_PARTS = 30


class ComponentMissing(LookupError):
    pass


class ComponentConflict(RuntimeError):
    pass


def _title(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Die Teilleistung braucht einen Namen")
    return cleaned


def _optional(value: Decimal | None) -> int | None:
    return None if value is None else hundredths(value)


def _snapshot(item: GradeComponent) -> dict:
    return {"revision": item.revision, "title": item.title, "exam_id": item.exam_id,
            "weight_hundredths": item.weight_hundredths, "grade_hundredths": item.grade_hundredths,
            "archived_at": item.archived_at.isoformat() if item.archived_at else None,
            "updated_at": item.updated_at.isoformat()}


class ComponentService:
    def __init__(self, repository: ComponentRepository):
        self.repository = repository

    def _module(self, module_id: int) -> None:
        module = self.repository.module(module_id)
        if module is None or module.archived_at is not None:
            raise ComponentMissing("Modul nicht gefunden")

    def _check_exam(self, exam_id: int | None, except_component: int | None = None) -> None:
        if exam_id is None:
            return
        if not self.repository.exam_exists(exam_id):
            raise ValueError("Prüfung nicht gefunden")
        if self.repository.exam_in_use(exam_id, except_component):
            raise ComponentConflict("Diese Prüfung zählt schon zu einer Teilleistung")

    def _current(self, component_id: int) -> GradeComponent:
        component = self.repository.find(component_id)
        if component is None:
            raise ComponentMissing("Teilleistung nicht gefunden")
        self._module(component.module_id)
        return component

    def create(self, module_id: int, title: str, weight: Decimal | None, grade: Decimal | None,
               exam_id: int | None) -> int:
        self._module(module_id)
        cleaned = _title(title)
        self._check_exam(exam_id)
        if self.repository.count_active(module_id) >= MAX_PARTS:
            raise ValueError("Zu viele Teilleistungen in diesem Modul")
        now = utc_now()
        self.repository.add(GradeComponent(
            module_id=module_id, exam_id=exam_id, title=cleaned, weight_hundredths=_optional(weight),
            grade_hundredths=_optional(grade), revision=1, history=[], created_at=now, updated_at=now))
        return module_id

    def change(self, component_id: int, expected_revision: int, changes: dict) -> int:
        """``changes`` holds only the fields the caller sent, so ``grade: None`` clears the grade."""
        component = self._current(component_id)
        if component.archived_at is not None:
            raise ComponentMissing("Teilleistung wurde entfernt")
        values: dict = {}
        if "title" in changes:
            values["title"] = _title(changes["title"] or "")
        if "weight" in changes:
            values["weight_hundredths"] = _optional(changes["weight"])
        if "grade" in changes:
            values["grade_hundredths"] = _optional(changes["grade"])
        if "exam_id" in changes:
            self._check_exam(changes["exam_id"], component_id)
            values["exam_id"] = changes["exam_id"]
        if values:
            self._save(component, expected_revision, values)
        return component.module_id

    def set_archived(self, component_id: int, expected_revision: int, archived: bool) -> int:
        component = self._current(component_id)
        if (component.archived_at is not None) == archived:
            raise ComponentConflict("Die Teilleistung hat diesen Stand bereits")
        values: dict = {"archived_at": utc_now() if archived else None}
        if (not archived and component.exam_id is not None
                and self.repository.exam_in_use(component.exam_id, component_id)):
            # Another part counts this exam meanwhile; the restored one keeps everything else.
            values["exam_id"] = None
        self._save(component, expected_revision, values)
        return component.module_id

    def _save(self, component: GradeComponent, expected_revision: int, values: dict) -> None:
        values |= {"updated_at": utc_now(), "history": [*component.history, _snapshot(component)]}
        if component.revision != expected_revision or not self.repository.update(
                component.id, expected_revision, values):
            raise ComponentConflict("Die Teilleistung wurde zwischenzeitlich geändert")
