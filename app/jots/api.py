# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP route for the incorporation status. Capture and assignment live in app.web.api."""

from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.host.lease import HostCoordinator
from app.jots.service import JotService
from app.jots.store import JotError, JotMissing
from app.web.schemas import JotView


class JotStatusInput(BaseModel):
    incorporated: bool
    note_id: UUID | None = None


def jots_router(service: JotService, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/jots")

    @router.patch("/{jot_id}/status", response_model=JotView)
    def set_status(jot_id: UUID, payload: JotStatusInput):
        coordinator.assert_writer()
        try:
            return service.set_incorporated(str(jot_id), payload.incorporated,
                                            str(payload.note_id) if payload.note_id else None)
        except JotMissing as exc:
            raise HTTPException(404, str(exc)) from None
        except JotError as exc:
            raise HTTPException(400, str(exc)) from None

    return router
