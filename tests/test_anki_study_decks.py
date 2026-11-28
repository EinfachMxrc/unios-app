# SPDX-License-Identifier: AGPL-3.0-or-later

"""Deck summaries, next intervals and written cards against a real Anki collection."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi.testclient import TestClient

from app.anki.collection import ensure_notetype, open_collection, write_study_mode
from app.anki.study_faces import plain_face
from app.db.models import AnkiCard, AnkiCardQueue, Course, Exam, LearningTopic
from app.main import create_app


def _client(settings, coordinator):
    write_study_mode(settings, "integrated")
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def _course(factory, name="Mathematik", exam_in_days=12):
    with factory() as session:
        course = Course(source="synthetic", source_id=name, name=name)
        session.add(course)
        session.flush()
        now = datetime.now(UTC)
        for key, title, days in (("past", "Alte Probeklausur", -9), ("late", "Zweittermin", exam_in_days + 40),
                                 ("next", "Klausur", exam_in_days)):
            session.add(Exam(course_id=course.id, source_key=f"{name}-{key}", title=title,
                             exam_at=now + timedelta(days=days)))
        session.commit()
        return course.id


def _add(col, deck, count):
    deck_id = col.decks.id(deck)
    model = col.models.by_name("Basic")
    ids = []
    for index in range(count):
        note = col.new_note(model)
        note["Front"] = f"Synthetic {deck} {index}"
        note["Back"] = "Answer"
        col.add_note(note, deck_id)
        ids.append(int(note.cards()[0].id))
    return int(deck_id), ids


def _summary(client, name):
    response = client.get("/api/anki/study/decks")
    assert response.status_code == 200, response.text
    return next(deck for deck in response.json()["decks"] if deck["name"] == name)


def _review(client, card_id, rating, deck_id):
    review_id = str(uuid4())
    response = client.post("/api/anki/study/reviews", json={
        "card_id": card_id, "rating": rating, "review_id": review_id, "study_deck_id": deck_id})
    assert response.status_code == 200, response.text
    return review_id


def test_summaries_name_the_course_and_its_next_exam(settings, factory, coordinator):
    course_id = _course(factory)
    with open_collection(settings) as col:
        _add(col, "Uni::Mathematik::Analysis", 2)
        _add(col, "Spanisch", 1)
    with _client(settings, coordinator) as client:
        parent = _summary(client, "Uni::Mathematik")
        child = _summary(client, "Uni::Mathematik::Analysis")
        foreign = _summary(client, "Spanisch")
    for deck in (parent, child):
        assert deck["course"] == {"id": course_id, "name": "Mathematik"}
        assert deck["exam"]["title"] == "Klausur"
    assert (parent["cards"], parent["scope_cards"]) == (0, 2)
    assert parent["counts"] == {"new": 2, "learning": 0, "review": 0}
    assert foreign["course"] is None and foreign["exam"] is None
    assert foreign["next_due"] is None and foreign["reviewed_today"] == 0


def test_bound_cards_name_their_course_outside_the_uni_folder(settings, factory, coordinator):
    course_id = _course(factory)
    with factory() as session:
        topic = LearningTopic(course_id=course_id, slug="grenzwerte", name="Grenzwerte")
        session.add(topic)
        session.flush()
        queue = AnkiCardQueue(status="pushed", payload="{}", topic_id=topic.id, origin="ai")
        session.add(queue)
        session.flush()
        queue_id = queue.id
        with open_collection(settings) as col:
            _add(col, "Verschoben", 1)
            model = ensure_notetype(col, "basic")
            note = col.new_note(model)
            note["Front"], note["Back"], note["UniOSId"] = "Frage", "Antwort", f"unios-{queue_id}"
            col.add_note(note, col.decks.id("Zugeordnet"))
            session.add(AnkiCard(queue_id=queue_id, note_id=str(note.id)))
        session.commit()
    with _client(settings, coordinator) as client:
        assert _summary(client, "Zugeordnet")["course"] == {"id": course_id, "name": "Mathematik"}
        assert _summary(client, "Verschoben")["course"] is None


def test_summaries_report_todays_answers_and_the_next_return(settings, factory, coordinator):
    with open_collection(settings) as col:
        deck_id, cards = _add(col, "Uni::A", 1)
    with _client(settings, coordinator) as client:
        _review(client, cards[0], 4, deck_id)
        parent = _summary(client, "Uni")
    assert parent["reviewed_today"] == 1
    assert datetime.fromisoformat(parent["next_due"]) > datetime.now(UTC)
    assert parent["counts"] == {"new": 0, "learning": 0, "review": 0}


def test_due_cards_announce_the_intervals_anki_then_applies(settings, factory, coordinator):
    with open_collection(settings) as col:
        deck_id, cards = _add(col, "Uni::A", 1)
    with _client(settings, coordinator) as client:
        card = client.get("/api/anki/study/due", params={"deck": "Uni::A"}).json()["cards"][0]
        intervals = card["intervals"]
        assert 0 < intervals["again"] <= intervals["hard"] <= intervals["good"] <= intervals["easy"]
        assert intervals["easy"] >= 86_400
        _review(client, cards[0], 4, deck_id)
    with open_collection(settings) as col:
        assert col.get_card(cards[0]).ivl * 86_400 == intervals["easy"]


def test_reading_summaries_keeps_the_last_answer_undoable(settings, factory, coordinator):
    with open_collection(settings) as col:
        deck_id, cards = _add(col, "Uni::A", 2)
    with _client(settings, coordinator) as client:
        review_id = _review(client, cards[0], 3, deck_id)
        _summary(client, "Uni::A")
        client.get("/api/anki/study/due", params={"deck": "Uni::A"})
        _summary(client, "Uni::A")
        undone = client.post("/api/anki/study/reviews/undo",
                             json={"review_id": review_id, "card_id": cards[0], "rating": 3})
        assert undone.status_code == 200, undone.text
        assert undone.json()["card"]["intervals"]["good"] > 0
        assert _summary(client, "Uni::A")["reviewed_today"] == 0


def test_written_cards_are_stored_once_as_literal_text(settings, factory, coordinator):
    with _client(settings, coordinator) as client:
        created = client.post("/api/anki/study/decks", json={"name": " Uni :: Mathematik "})
        assert created.status_code == 200, created.text
        deck = created.json()
        assert deck["name"] == "Uni::Mathematik"
        assert client.post("/api/anki/study/decks", json={"name": "Uni::Mathematik"}).json() == deck
        path = f"/api/anki/study/decks/{deck['deck_id']}/cards"
        payload = {"mutation_id": str(uuid4()), "front": "Gilt 1 < 2 & <b>?", "back": "Ja.\nImmer."}
        first = client.post(path, json=payload).json()
        replay = client.post(path, json=payload).json()
        assert first["already_applied"] is False and replay["already_applied"] is True
        assert replay["card"]["id"] == first["card"]["id"]
        assert first["card"]["editable"] == {"front": payload["front"], "back": payload["back"]}
        assert "<b>?" not in first["card"]["front_html"]
        conflict = client.post(path, json={**payload, "back": "Nein."})
        assert conflict.status_code == 409
        assert _summary(client, "Uni::Mathematik")["counts"]["new"] == 1
        due = client.get("/api/anki/study/due", params={"deck": "Uni::Mathematik"}).json()
        card_id = due["cards"][0]["id"]
        review_id = _review(client, card_id, 3, deck["deck_id"])
        undone = client.post("/api/anki/study/reviews/undo",
                             json={"review_id": review_id, "card_id": card_id, "rating": 3})
        assert undone.status_code == 200, undone.text


def test_editing_a_written_card_keeps_front_out_of_the_back(settings, factory, coordinator):
    with _client(settings, coordinator) as client:
        deck = client.post("/api/anki/study/decks", json={"name": "Frei"}).json()
        card = client.post(f"/api/anki/study/decks/{deck['deck_id']}/cards", json={
            "mutation_id": str(uuid4()), "front": "Frage", "back": "Antwort"}).json()["card"]
        edited = client.put(f"/api/anki/study/cards/{card['id']}",
                            json={"front": "Frage <neu>", "back": "Zeile 1\nZeile 2", "plain": True})
        assert edited.status_code == 200, edited.text
        assert edited.json()["editable"] == {"front": "Frage <neu>", "back": "Zeile 1\nZeile 2"}


def test_writing_rejects_unknown_decks_bad_names_and_empty_faces(settings, factory, coordinator):
    with _client(settings, coordinator) as client:
        payload = {"mutation_id": str(uuid4()), "front": "Frage", "back": "Antwort"}
        assert client.post("/api/anki/study/decks/987654321/cards", json=payload).status_code == 404
        for name in ("   ", "Uni::", 'A"B', "x" * 701):
            assert client.post("/api/anki/study/decks", json={"name": name}).status_code == 422, name
        deck = client.post("/api/anki/study/decks", json={"name": "Frei"}).json()
        blank = {**payload, "back": "   "}
        assert client.post(f"/api/anki/study/decks/{deck['deck_id']}/cards", json=blank).status_code == 422


def test_deck_routes_require_the_integrated_mode(settings, factory, coordinator):
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        assert client.get("/api/anki/study/decks").status_code == 409
        assert client.post("/api/anki/study/decks", json={"name": "Frei"}).status_code == 409


def test_formatted_fields_are_not_offered_for_plain_editing():
    assert plain_face("a &lt; b<br/>c&nbsp;d") == "a < b\nc d"
    assert plain_face("<b>fett</b>") is None
    assert plain_face('<img src="x.png">') is None
