# SPDX-License-Identifier: AGPL-3.0-or-later

"""HTTP contract for deck summaries, new decks and cards written into a deck."""

from collections.abc import Callable

from fastapi import APIRouter, HTTPException, Path

from app.anki.deck_schema import (
    DeckSummariesResponse,
    NewCardInput,
    NewCardResponse,
    NewDeck,
    NewDeckInput,
)
from app.anki.deck_service import DeckService
from app.anki.study_service import StudyError
from app.host.lease import HostCoordinator


def deck_router(service: DeckService, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/anki/study/decks")

    def run[Result](work: Callable[[], Result]) -> Result:
        try:
            return work()
        except StudyError as exc:
            raise HTTPException(exc.status_code, exc.detail) from exc

    @router.get("", response_model=DeckSummariesResponse, responses={409: {}})
    def summaries():
        return run(service.summaries)

    @router.post("", response_model=NewDeck, responses={409: {}})
    def create_deck(payload: NewDeckInput):
        coordinator.assert_writer()
        return run(lambda: service.create_deck(payload, coordinator.assert_writer))

    @router.post("/{deck_id}/cards", response_model=NewCardResponse, responses={404: {}, 409: {}})
    def write_card(payload: NewCardInput, deck_id: int = Path(gt=0)):
        coordinator.assert_writer()
        return run(lambda: service.write_card(deck_id, payload, coordinator.assert_writer))

    return router
