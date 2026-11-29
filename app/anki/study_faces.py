# SPDX-License-Identifier: AGPL-3.0-or-later

"""Read-only card projections: native next intervals and plain-text faces."""

import html
import re
from typing import Any

from anki.collection import CardId, Collection
from anki.notes import Note

_BREAK = re.compile(r"<br\s*/?>", re.IGNORECASE)
_MARKUP = re.compile(r"<[A-Za-z!/][^>]*>")
_DAY = 86_400


def plain_face(value: str) -> str | None:
    """The literal text of a field, or None if editing it as text would lose markup."""
    text = _BREAK.sub("\n", value)
    if _MARKUP.search(text):
        return None
    return html.unescape(text).replace("\xa0", " ")


def face_fields(note: Note) -> tuple[str, str] | None:
    model = note.note_type()
    pair = ("Text", "Back Extra") if model is not None and model["type"] == 1 else ("Front", "Back")
    return pair if all(name in note for name in pair) else None


def editable_faces(note: Note) -> dict[str, str] | None:
    pair = face_fields(note)
    if pair is None:
        return None
    front, back = (plain_face(note[name]) for name in pair)
    return None if front is None or back is None else {"front": front, "back": back}


def _normal_seconds(state: Any) -> int:
    kind = state.WhichOneof("kind")
    if kind == "learning":
        return int(state.learning.scheduled_secs)
    if kind == "relearning":
        return int(state.relearning.learning.scheduled_secs)
    if kind == "review":
        return int(state.review.scheduled_days) * _DAY
    return 0


def _state_seconds(state: Any) -> int:
    if state.WhichOneof("kind") != "filtered":
        return _normal_seconds(state.normal)
    if state.filtered.WhichOneof("kind") == "preview":
        return int(state.filtered.preview.scheduled_secs)
    return _normal_seconds(state.filtered.rescheduling.original_state)


def next_intervals(col: Collection, card_id: int) -> dict[str, int]:
    """What each answer button would schedule right now; asking changes nothing."""
    states = col._backend.get_scheduling_states(CardId(card_id))
    return {name: _state_seconds(getattr(states, name)) for name in ("again", "hard", "good", "easy")}
