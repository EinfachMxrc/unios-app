# SPDX-License-Identifier: AGPL-3.0-or-later
"""Database access for the incorporation state of quick notes."""

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import Assignment, Jot, Note


class JotRepository:
    def __init__(self, factory: sessionmaker[Session]):
        self.factory = factory

    def session(self) -> Session:
        return self.factory()

    @staticmethod
    def jot(session: Session, jot_id: str) -> Jot | None:
        return session.get(Jot, jot_id)

    @staticmethod
    def note(session: Session, note_id: str) -> Note | None:
        return session.get(Note, note_id)

    @staticmethod
    def captured_task(session: Session, jot_id: str) -> Assignment | None:
        return session.scalar(select(Assignment).where(Assignment.source == "smart_capture",
                                                       Assignment.source_key == jot_id))
