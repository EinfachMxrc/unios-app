# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read-only routes for the file pages."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from app.drop.service import DropFolderUnsafe
from app.library.service import CollectionMissing, Documents, LibraryService, OwnFiles


def library_router(service: LibraryService) -> APIRouter:
    router = APIRouter(prefix="/api/library")

    @router.get("/own", response_model=OwnFiles)
    def own_files():
        try:
            return service.own()
        except DropFolderUnsafe as exc:
            raise HTTPException(409, str(exc)) from None

    @router.get("/documents", response_model=Documents)
    def documents(collection: int | None = Query(None, ge=1), q: str = Query("", max_length=200),
                  sort: Literal["date", "name"] = "date", offset: int = Query(0, ge=0),
                  limit: int = Query(60, ge=1, le=100)):
        try:
            return service.documents(collection, q, sort, offset, limit)
        except CollectionMissing as exc:
            raise HTTPException(404, str(exc)) from None

    return router
