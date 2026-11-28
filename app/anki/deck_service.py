# SPDX-License-Identifier: AGPL-3.0-or-later

"""Which course and exam a deck prepares for, and idempotent card writing."""

from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, datetime

from anki.errors import AnkiException

from app.anki.collection import study_mode
from app.anki.deck_repository import CourseRow, DeckRepository, ExamRow
from app.anki.deck_schema import (
    DeckCourse,
    DeckExam,
    DeckSummariesResponse,
    DeckSummary,
    NewCardInput,
    NewCardResponse,
    NewDeck,
    NewDeckInput,
)
from app.anki.study_schema import StudyDeck
from app.anki.study_service import StudyError, StudyService
from app.learning.focus_repository import FocusRepository
from app.learning.focus_service import attribute_cards
from app.timeutil import as_utc

_ROOT = "uni"


def _segment(name: str) -> str:
    """A course name as one deck path segment: no separators, quotes or outer spaces."""
    return name.replace("::", " ").replace('"', "").strip().casefold()


def _within(name: str, parent: str) -> bool:
    return name == parent or name.startswith(f"{parent}::")


class DeckService:
    def __init__(self, repository: DeckRepository, focus: FocusRepository, study: StudyService):
        self._repository = repository
        self._focus = focus
        self._study = study

    def _require_integrated(self) -> None:
        if study_mode(self._repository.settings) != "integrated":
            raise StudyError(409, "Integrierter Lernmodus ist nicht aktiviert")

    @staticmethod
    def _named_course(deck: str, courses: list[CourseRow]) -> CourseRow | None:
        """UniOS files transferred course cards under `Uni::<course>`."""
        parts = deck.split("::")
        if len(parts) < 2 or parts[0].casefold() != _ROOT:
            return None
        wanted = _segment(parts[1])
        matches = [course for course in courses if wanted in {_segment(name) for name in course.names}]
        active = [course for course in matches if course.active]
        matches = active or matches
        return matches[0] if matches else None

    def _proven_courses(self, decks: list[StudyDeck], unnamed: list[StudyDeck]) -> dict[int, int]:
        """Decks whose every card, including subdecks, provably belongs to one course."""
        native = self._focus.native_projection()
        if native is None:
            return {}
        card_courses, _ = attribute_cards(self._focus.card_bindings(), native)
        deck_owners: defaultdict[int, set[int | None]] = defaultdict(set)
        for card in native.cards:
            deck_owners[card.deck_id].add(card_courses.get(card.id))
        found: dict[int, int] = {}
        for deck in unnamed:
            owners = {owner for item in decks if _within(item.name, deck.name)
                      for owner in deck_owners.get(item.deck_id, ())}
            owner = next(iter(owners)) if len(owners) == 1 else None
            if owner is not None:
                found[deck.deck_id] = owner
        return found

    def _next_exams(self, now: datetime) -> dict[int, ExamRow]:
        timezone = self._repository.settings.timezone
        today = datetime.combine(now.astimezone(timezone).date(), datetime.min.time(), timezone)
        exams: dict[int, ExamRow] = {}
        for exam in self._repository.upcoming_exams(today.astimezone(UTC)):
            exams.setdefault(exam.course_id, exam)
        return exams

    def summaries(self) -> DeckSummariesResponse:
        self._require_integrated()
        now = datetime.now(UTC)
        decks, activity = self._repository.native(int(now.timestamp()))
        courses = self._repository.courses()
        exams = self._next_exams(now)
        named = {deck.deck_id: self._named_course(deck.name, courses) for deck in decks}
        unnamed = [deck for deck in decks if named[deck.deck_id] is None and deck.scope_cards]
        proven = self._proven_courses(decks, unnamed) if unnamed else {}
        by_id = {course.id: course for course in courses}
        result: list[DeckSummary] = []
        for deck in decks:
            course = named[deck.deck_id] or by_id.get(proven.get(deck.deck_id, 0))
            exam = exams.get(course.id) if course else None
            scope = [item.deck_id for item in decks if _within(item.name, deck.name)]
            upcoming = [activity.next_due[item] for item in scope if item in activity.next_due]
            result.append(DeckSummary(
                deck_id=deck.deck_id, name=deck.name, cards=deck.cards, scope_cards=deck.scope_cards,
                counts=deck.counts,
                reviewed_today=sum(activity.reviewed_today.get(item, 0) for item in scope),
                next_due=datetime.fromtimestamp(min(upcoming), UTC).isoformat() if upcoming else None,
                filtered=deck.deck_id in activity.filtered,
                course=DeckCourse(id=course.id, name=course.label) if course else None,
                exam=DeckExam(id=exam.id, title=exam.title,
                              exam_at=as_utc(exam.exam_at).isoformat()) if exam else None))
        return DeckSummariesResponse(decks=result, generated_at=now.isoformat())

    def create_deck(self, payload: NewDeckInput, guard: Callable[[], None]) -> NewDeck:
        self._require_integrated()
        try:
            identifier, name = self._repository.create_deck(payload.name, guard)
        except AnkiException as exc:
            raise StudyError(422, "Anki kann unter diesem Namen keinen Stapel anlegen") from exc
        return NewDeck(deck_id=identifier, name=name)

    def write_card(self, deck_id: int, payload: NewCardInput, guard: Callable[[], None]) -> NewCardResponse:
        self._require_integrated()
        written = self._repository.write_note(deck_id, f"unios-written-{payload.mutation_id.hex}",
                                              payload.front, payload.back, guard)
        if written is None:
            raise StudyError(404, "Stapel nicht gefunden oder nimmt keine neuen Karten auf")
        if not written.matches:
            raise StudyError(409, "Diese Speicherkennung wurde bereits für anderen Inhalt verwendet")
        return NewCardResponse(card=self._study.present_cards([written.card])[0],
                               already_applied=written.existed)
