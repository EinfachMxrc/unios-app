# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP routes for personal tasks. Trashing and restoring live with the trash."""

from collections.abc import Callable
from datetime import date
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.host.lease import HostCoordinator
from app.tasks.service import (
    NewTask,
    TaskConflict,
    TaskMissing,
    TaskService,
    TaskStatus,
    TaskView,
)

# Generous bound for the raw request; the service applies the real label rules.
MAX_RAW_LABELS = 50


class TaskInput(BaseModel):
    id: UUID
    title: str = Field(min_length=1, max_length=300)
    notes: str = Field(default="", max_length=20_000)
    due_on: date | None = None
    course_id: int | None = Field(default=None, ge=1)
    parent_id: UUID | None = None
    labels: list[str] = Field(default_factory=list, max_length=MAX_RAW_LABELS)


class TaskChange(BaseModel):
    expected_revision: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=300)
    notes: str | None = Field(default=None, max_length=20_000)
    status: TaskStatus | None = None
    due_on: date | None = None
    course_id: int | None = Field(default=None, ge=1)
    labels: list[str] | None = Field(default=None, max_length=MAX_RAW_LABELS)


class TaskMove(BaseModel):
    expected_revision: int = Field(ge=1)
    before_id: UUID | None
    status: TaskStatus | None = None


class TasksView(BaseModel):
    tasks: list[TaskView]


def _answer(action: Callable[[], TaskView]) -> TaskView:
    try:
        return action()
    except TaskMissing as exc:
        raise HTTPException(404, str(exc)) from None
    except TaskConflict as exc:
        raise HTTPException(409, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


def tasks_router(service: TaskService, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/tasks")

    @router.get("", response_model=TasksView)
    def list_tasks():
        return {"tasks": service.list()}

    @router.get("/{task_id}", response_model=TaskView)
    def read_task(task_id: UUID):
        try:
            return service.read(str(task_id))
        except TaskMissing as exc:
            raise HTTPException(404, str(exc)) from None

    @router.post("", response_model=TaskView, status_code=201)
    def create_task(payload: TaskInput):
        coordinator.assert_writer()
        new = NewTask.model_validate(payload.model_dump(mode="json"))
        return _answer(lambda: service.create(new))

    @router.patch("/{task_id}", response_model=TaskView)
    def change_task(task_id: UUID, payload: TaskChange):
        coordinator.assert_writer()
        changes = payload.model_dump(exclude_unset=True, exclude={"expected_revision"})
        return _answer(lambda: service.change(str(task_id), payload.expected_revision, changes))

    @router.post("/{task_id}/move", response_model=TaskView)
    def move_task(task_id: UUID, payload: TaskMove):
        coordinator.assert_writer()
        before = None if payload.before_id is None else str(payload.before_id)
        return _answer(lambda: service.move(str(task_id), payload.expected_revision, before, payload.status))

    return router
