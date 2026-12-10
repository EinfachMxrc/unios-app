# SPDX-License-Identifier: AGPL-3.0-or-later

"""Deck summaries per course and exam, and cards written directly into a deck."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.anki.study_schema import StudyCard, StudyCounts


class DeckCourse(BaseModel):
    id: int
    name: str


class DeckExam(BaseModel):
    id: int
    title: str
    exam_at: str


class DeckSummary(BaseModel):
    deck_id: int
    name: str
    cards: int
    scope_cards: int
    counts: StudyCounts
    reviewed_today: int = Field(ge=0)
    next_due: str | None
    filtered: bool
    course: DeckCourse | None
    exam: DeckExam | None


class DeckSummariesResponse(BaseModel):
    decks: list[DeckSummary]
    generated_at: str


class NewDeckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # `Uni::<course>::<deck>` carries course names of up to 500 characters.
    name: str = Field(min_length=1, max_length=700)

    @field_validator("name")
    @classmethod
    def deck_path(cls, value: str) -> str:
        parts = [part.strip() for part in value.split("::")]
        if not all(parts) or not "".join(parts).isprintable() or '"' in value:
            raise ValueError("Ungültiger Stapelname")
        return "::".join(parts)


class NewDeck(BaseModel):
    deck_id: int
    name: str


class NewCardInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mutation_id: UUID
    front: str = Field(min_length=1, max_length=4000)
    back: str = Field(min_length=1, max_length=8000)

    @field_validator("front", "back")
    @classmethod
    def nonblank(cls, value: str) -> str:
        value = value.replace("\r\n", "\n").strip()
        if not value:
            raise ValueError("Leerer Karteninhalt")
        return value


class NewCardResponse(BaseModel):
    card: StudyCard
    already_applied: bool
