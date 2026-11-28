# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.assignments.progress import ProgressStatus
from app.assignments.repository import AssignmentRepository, ProgressRepository
from app.assignments.service import (
    AssignmentService,
    ProgressConflict,
    ProgressMissing,
    ProgressService,
    ProgressView,
)
from app.web.schemas import AssignmentView


class ConfirmDeadline(BaseModel):
    due_at: datetime
    expected_due_at: datetime | None = None
    delivery: Literal["unknown", "in_person", "online"] = "unknown"


class ProgressChange(BaseModel):
    status: ProgressStatus
    expected_revision: int = Field(ge=0)


def assignment_router(settings, factory, coordinator):
    router = APIRouter(prefix="/api/assignments")
    repository = AssignmentRepository(factory)
    service = AssignmentService(repository, coordinator)
    progress = ProgressService(ProgressRepository(factory), coordinator, settings)

    @router.get("/{assignment_id}/progress", response_model=ProgressView)
    def read_progress(assignment_id: int):
        try:
            return progress.view(assignment_id)
        except ProgressMissing as exc:
            raise HTTPException(404, str(exc)) from None

    @router.put("/{assignment_id}/progress", response_model=ProgressView)
    def change_progress(assignment_id: int, payload: ProgressChange):
        try:
            return progress.change(assignment_id, payload.expected_revision, payload.status)
        except ProgressMissing as exc:
            raise HTTPException(404, str(exc)) from None
        except ProgressConflict as exc:
            raise HTTPException(409, str(exc)) from None

    @router.get("/unresolved", response_model=list[AssignmentView])
    def unresolved():
        return [AssignmentView.model_validate(item, from_attributes=True) for item in repository.unresolved()]

    @router.post("/{assignment_id}/deadline")
    def confirm(assignment_id: int, payload: ConfirmDeadline):
        try:
            service.confirm(assignment_id, payload)
        except LookupError as exc:
            raise HTTPException(404, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"ok": True}

    return router
