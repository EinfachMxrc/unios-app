# SPDX-License-Identifier: AGPL-3.0-or-later
"""Find an entry by the number behind its readable identifier."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.codes import NOTE_PREFIX
from app.db.models import Jot, Note


def by_number(session: Session, prefix: str, number: int) -> Note | Jot | None:
    """Trashed entries stay hidden, as everywhere else (app.db.trash)."""
    if prefix == NOTE_PREFIX:
        return session.scalar(select(Note).where(Note.number == number))
    return session.scalar(select(Jot).where(Jot.number == number))
