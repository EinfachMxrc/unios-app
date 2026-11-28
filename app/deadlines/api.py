# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP route of the grouped deadline list."""

from fastapi import APIRouter

from app.deadlines.service import DeadlineOverview, DeadlineOverviewService


def deadline_overview_router(service: DeadlineOverviewService) -> APIRouter:
    router = APIRouter(prefix="/api/deadlines")

    @router.get("/overview", response_model=DeadlineOverview)
    def overview():
        return service.overview()

    return router
