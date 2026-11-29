# SPDX-License-Identifier: AGPL-3.0-or-later

"""Deck facts from the Anki collection and course/exam rows from SQL, without rules."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from anki.collection import Collection
from anki.decks import DeckId
from anki.notes import NoteId
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.anki.card_schema import plain_card_html
from app.anki.collection import ensure_notetype, open_collection
from app.anki.study_repository import card_data, deck_projection
from app.anki.study_schema import StudyDeck
from app.config import Settings
from app.db.models import Course, Exam

_DAY = 86_400


@dataclass(frozen=True)
class DeckActivity:
    """Per home deck, without subdecks: answers since the rollover and the next return."""

    reviewed_today: dict[int, int]
    next_due: dict[int, int]
    filtered: set[int]


@dataclass(frozen=True)
class CourseRow:
    id: int
    names: tuple[str, ...]
    label: str
    active: bool


@dataclass(frozen=True)
class ExamRow:
    id: int
    course_id: int
    title: str
    exam_at: datetime


@dataclass(frozen=True)
class WrittenNote:
    card: dict[str, Any]
    matches: bool
    existed: bool


def _activity(col: Collection, now: int) -> DeckActivity:
    assert col.db is not None
    today, cutoff = col.sched.today, col.sched.day_cutoff
    reviewed = {int(deck): int(count) for deck, count in col.db.all(
        "SELECT CASE WHEN c.odid > 0 THEN c.odid ELSE c.did END AS home, count(*) FROM revlog r "
        "JOIN cards c ON c.id = r.cid WHERE r.id >= ? AND r.ease > 0 GROUP BY home", (cutoff - _DAY) * 1000)}
    upcoming: dict[int, int] = {}
    # Intraday learning stores seconds; review and day learning store scheduler days.
    for deck, queue, due in col.db.all(
            "SELECT did, queue, min(due) FROM cards WHERE (queue = 1 AND due > ?) "
            "OR (queue IN (2, 3) AND due > ?) GROUP BY did, queue", now, today):
        moment = int(due) if queue == 1 else cutoff + (int(due) - today - 1) * _DAY
        upcoming[int(deck)] = min(moment, upcoming.get(int(deck), moment))
    filtered = {int(deck.id) for deck in col.decks.all_names_and_ids() if col.decks.is_filtered(DeckId(deck.id))}
    return DeckActivity(reviewed, upcoming, filtered)


class DeckRepository:
    def __init__(self, settings: Settings, factory: Callable[[], Session]):
        self.settings = settings
        self._factory = factory

    def native(self, now: int) -> tuple[list[StudyDeck], DeckActivity]:
        # Reads only, so the reviewer's native undo step stays available.
        with open_collection(self.settings, preserve_study_undo=True) as col:
            decks, _ = deck_projection(col)
            return decks, _activity(col, now)

    def courses(self) -> list[CourseRow]:
        with self._factory() as session:
            rows = session.scalars(select(Course).order_by(Course.id)).all()
            return [CourseRow(row.id, tuple(name for name in (row.name, row.display_name, row.short_name) if name),
                              row.display_name or row.name, row.is_active) for row in rows]

    def upcoming_exams(self, since: datetime) -> list[ExamRow]:
        with self._factory() as session:
            rows = session.scalars(select(Exam).where(Exam.course_id.is_not(None), Exam.exam_at.is_not(None),
                                                      Exam.exam_at >= since).order_by(Exam.exam_at, Exam.id)).all()
            return [ExamRow(row.id, row.course_id, row.title, row.exam_at) for row in rows
                    if row.course_id is not None and row.exam_at is not None]

    def create_deck(self, name: str, guard: Callable[[], None]) -> tuple[int, str]:
        with open_collection(self.settings, access_guard=guard) as col:
            identifier = col.decks.id(name)
            assert identifier is not None
            return int(identifier), col.decks.name(identifier)

    def write_note(self, deck_id: int, guid: str, front: str, back: str,
                   guard: Callable[[], None]) -> WrittenNote | None:
        """Add one Basic note under a stable guid; None means the deck cannot take cards."""
        fields = plain_card_html(front), plain_card_html(back)
        with open_collection(self.settings, access_guard=guard) as col:
            assert col.db is not None
            existing = col.db.scalar("SELECT id FROM notes WHERE guid = ?", guid)
            if existing is None:
                if not col.decks.have(DeckId(deck_id)) or col.decks.is_filtered(DeckId(deck_id)):
                    return None
                note = col.new_note(ensure_notetype(col, "basic"))
                note.guid = guid
                note["Front"], note["Back"] = fields
                guard()
                col.add_note(note, DeckId(deck_id))
            else:
                note = col.get_note(NoteId(existing))
            matches = "Front" in note and "Back" in note and (note["Front"], note["Back"]) == fields
            return WrittenNote(card_data(col, int(note.card_ids()[0]), None), matches, existing is not None)
