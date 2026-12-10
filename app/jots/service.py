# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules for marking a quick note as worked into a note, and opening it again."""

from app.db.models import utc_now
from app.jots.repository import JotRepository
from app.jots.store import JotError, JotMissing


class JotService:
    def __init__(self, repository: JotRepository):
        self.repository = repository

    def set_incorporated(self, jot_id: str, incorporated: bool, note_id: str | None) -> dict:
        """Only the status changes; text, course and the own note assignment stay as they are."""
        if incorporated and note_id is None:
            raise JotError("Zum Einarbeiten gehört eine Notiz")
        with self.repository.session() as session:
            jot = self.repository.jot(session, jot_id)
            if jot is None:
                raise JotMissing("Eintrag nicht gefunden")
            target = note_id if incorporated else None
            if target is not None and self.repository.note(session, target) is None:
                raise JotMissing("Notiz nicht gefunden")
            # A repeated request keeps the first moment it happened.
            if jot.incorporated_note_id != target or (jot.incorporated_at is None) != (target is None):
                jot.incorporated_note_id = target
                jot.incorporated_at = utc_now() if target is not None else None
                jot.updated_at = utc_now()
                session.commit()
                # Answer with stored values, so repeats and lists report the same timestamps.
                session.refresh(jot)
            task = self.repository.captured_task(session, jot.id)
            data = {column.name: getattr(jot, column.name) for column in jot.__table__.columns}
            return {**data, "code": jot.code, "task_id": task.id if task else None,
                    "task_course_id": task.course_id if task else None}
