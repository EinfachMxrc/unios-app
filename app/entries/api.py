# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP route that resolves identifiers such as NOT-12."""

from fastapi import APIRouter, HTTPException
from sqlalchemy.orm import Session, sessionmaker

from app.entries.service import EntryView, resolve


def entries_router(factory: sessionmaker[Session]) -> APIRouter:
    router = APIRouter(prefix="/api/entries")

    @router.get("/{code}", response_model=EntryView)
    def entry(code: str):
        with factory() as session:
            found = resolve(session, code)
        if found is None:
            raise HTTPException(404, "Zu dieser Kennung gibt es keinen Eintrag")
        return found

    return router
