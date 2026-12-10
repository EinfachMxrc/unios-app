# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP routes for the exam timeline."""

from collections.abc import Callable
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.exams.service import (
    MAX_DECKS,
    ExamConflict,
    ExamLocked,
    ExamMissing,
    ExamService,
    ExamStatus,
    ExamsView,
    ExamView,
)
from app.host.lease import HostCoordinator


class ExamInput(BaseModel):
    id: UUID
    title: str = Field(min_length=1, max_length=500)
    exam_at: datetime | None = None
    course_id: int | None = Field(default=None, ge=1)
    location: str | None = Field(default=None, max_length=200)
    status: ExamStatus = "upcoming"


class ExamChange(BaseModel):
    expected_revision: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=500)
    exam_at: datetime | None = None
    course_id: int | None = Field(default=None, ge=1)
    location: str | None = Field(default=None, max_length=200)
    status: ExamStatus | None = None


class ExamRevision(BaseModel):
    expected_revision: int = Field(ge=1)


class ExamDeckInput(BaseModel):
    deck_id: int = Field(gt=0, le=2**63 - 1)
    name: str = Field(min_length=1, max_length=300)


class ExamDecksInput(BaseModel):
    expected_revision: int = Field(ge=1)
    decks: list[ExamDeckInput] = Field(max_length=MAX_DECKS)


class ExamBlockInput(BaseModel):
    topic_id: int = Field(ge=1)
    starts_at: datetime
    duration_minutes: int = Field(ge=15, le=480)


def _call[Result](action: Callable[[], Result]) -> Result:
    try:
        return action()
    except ExamMissing as exc:
        raise HTTPException(404, str(exc)) from None
    except ExamConflict as exc:
        raise HTTPException(409, str(exc)) from None
    except ExamLocked as exc:
        raise HTTPException(403, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


def exams_router(service: ExamService, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/exams", tags=["exams"])

    @router.get("", response_model=ExamsView)
    def overview(include_archived: bool = False):
        return service.overview(include_archived)

    @router.post("", response_model=ExamView, status_code=201)
    def create_exam(payload: ExamInput):
        coordinator.assert_writer()
        return _call(lambda: service.create(str(payload.id), payload.title, payload.exam_at,
                                            payload.course_id, payload.location, payload.status))

    @router.patch("/{exam_id}", response_model=ExamView)
    def change_exam(exam_id: int, payload: ExamChange):
        coordinator.assert_writer()
        changes = payload.model_dump(exclude_unset=True, exclude={"expected_revision"})
        return _call(lambda: service.change(exam_id, payload.expected_revision, changes))

    @router.post("/{exam_id}/archive", response_model=ExamView)
    def archive_exam(exam_id: int, payload: ExamRevision):
        coordinator.assert_writer()
        return _call(lambda: service.set_archived(exam_id, payload.expected_revision, True))

    @router.post("/{exam_id}/restore", response_model=ExamView)
    def restore_exam(exam_id: int, payload: ExamRevision):
        coordinator.assert_writer()
        return _call(lambda: service.set_archived(exam_id, payload.expected_revision, False))

    @router.put("/{exam_id}/decks", response_model=ExamView)
    def set_decks(exam_id: int, payload: ExamDecksInput):
        coordinator.assert_writer()
        decks = [(deck.deck_id, deck.name) for deck in payload.decks]
        return _call(lambda: service.set_decks(exam_id, payload.expected_revision, decks))

    @router.post("/{exam_id}/blocks", response_model=ExamView, status_code=201)
    def plan_block(exam_id: int, payload: ExamBlockInput):
        coordinator.assert_writer()
        return _call(lambda: service.plan_block(exam_id, payload.topic_id, payload.starts_at,
                                                payload.duration_minutes))

    @router.post("/{exam_id}/blocks/{block_id}/remove", response_model=ExamView)
    def remove_block(exam_id: int, block_id: int):
        coordinator.assert_writer()
        return _call(lambda: service.remove_block(exam_id, block_id))

    return router
