# SPDX-License-Identifier: AGPL-3.0-or-later
"""Turn a typed identifier into the entry it names and the page that shows it."""

from typing import Literal

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.codes import format_code, parse_code
from app.db.models import Note
from app.entries import repository

TITLE_LENGTH = 120


class EntryView(BaseModel):
    code: str
    kind: Literal["note", "jot"]
    id: str
    title: str
    course_id: int | None
    url: str


def resolve(session: Session, value: str) -> EntryView | None:
    parsed = parse_code(value)
    if parsed is None:
        return None
    entry = repository.by_number(session, *parsed)
    if entry is None:
        return None
    code = str(format_code(*parsed))
    if isinstance(entry, Note):
        return EntryView(code=code, kind="note", id=entry.id, title=entry.title,
                         course_id=entry.course_id, url=f"/notes?id={entry.id}")
    return EntryView(code=code, kind="jot", id=entry.id, title=entry.body[:TITLE_LENGTH],
                     course_id=entry.course_id, url=f"/jots#jot-{entry.id}")
