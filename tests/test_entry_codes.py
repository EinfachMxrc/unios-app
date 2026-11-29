# SPDX-License-Identifier: AGPL-3.0-or-later

"""Notes and quick notes carry short identifiers that search and links understand."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db.codes import parse_code
from app.db.models import Course
from app.main import create_app
from app.notes.store import create_note


def prepare(factory) -> int:
    with factory() as session:
        session.execute(text("CREATE VIRTUAL TABLE jots_fts USING fts5(jot_id UNINDEXED, body)"))
        session.execute(text("CREATE VIRTUAL TABLE notes_fts USING fts5(note_id UNINDEXED, title, body)"))
        session.execute(text("CREATE VIRTUAL TABLE resource_texts_fts USING fts5(text, content='resource_texts', content_rowid='id')"))
        course = Course(source="moodle", source_id="1", name="Mathematik")
        session.add(course)
        session.commit()
        return course.id


def capture(client, body: str, **extra) -> dict:
    response = client.post("/api/jots", json={"id": str(uuid4()), "kind": "thought", "body": body,
                                              "created_at": datetime.now(UTC).isoformat(), **extra})
    assert response.status_code == 200, response.text
    return response.json()


def new_note(client, course_id: int, title: str, body: str = "") -> dict:
    response = client.post("/api/notes", json={"course_id": course_id, "title": title, "body": body})
    assert response.status_code == 201, response.text
    return response.json()["note"]


@pytest.mark.parametrize(("value", "expected"), [
    ("NOT-12", ("NOT", 12)), (" jot-3 ", ("JOT", 3)), ("Not-1", ("NOT", 1)),
    ("NOT-0", None), ("NOT-012", None), ("NOT12", None), ("ABC-1", None),
    ("NOT-1 Extra", None), ("NOT-1234567890", None), ("", None),
])
def test_only_exact_codes_are_recognised(value, expected):
    assert parse_code(value) == expected


def test_codes_count_per_kind_and_are_never_reused(settings, factory, coordinator):
    course_id = prepare(factory)
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        first = new_note(client, course_id, "Erste")
        second = new_note(client, course_id, "Zweite")
        assert (first["code"], second["code"]) == ("NOT-1", "NOT-2")
        assert capture(client, "Eins")["code"] == "JOT-1"
        assert capture(client, "Zwei")["code"] == "JOT-2"
        # Erasing the newest note must not hand its code to the next one.
        assert client.post(f"/api/notes/{second['id']}/trash").status_code == 200
        assert client.delete(f"/api/trash/note/{second['id']}").status_code in {200, 204}
        assert new_note(client, course_id, "Dritte")["code"] == "NOT-3"
        listed = client.get("/api/notes").json()["notes"]
        assert {item["code"] for item in listed} == {"NOT-1", "NOT-3"}


def test_search_filter_and_resolver_find_an_entry_by_its_code(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        note_id = create_note(session, settings, course_id=course_id, resource_id=None,
                              title="Eigenwerte", body="Charakteristisches Polynom aufstellen.").id
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        jot = capture(client, "Frage zur Determinante")
        found = client.get("/api/search", params={"q": "not-1"}).json()
        assert [(item["id"], item["code"]) for item in found["note_results"]] == [(note_id, "NOT-1")]
        assert found["jot_results"] == []
        quick = client.get("/api/search", params={"q": "JOT-1"}).json()["jot_results"]
        assert [(item["id"], item["code"]) for item in quick] == [(jot["id"], "JOT-1")]
        # Ordinary words and structured searches show the code as well.
        assert client.get("/api/search", params={"q": "Polynom"}).json()["note_results"][0]["code"] == "NOT-1"
        typed = client.get("/api/search", params={"q": "Determinante", "type": "jot"}).json()
        assert typed["jot_results"][0]["code"] == "JOT-1"
        assert client.get("/api/search", params={"q": "NOT-1", "course_id": course_id + 1}).json()["note_results"] == []
        narrowed = client.get("/api/search", params={"q": "NOT-1", "type": "note"}).json()
        assert [item["id"] for item in narrowed["note_results"]] == [note_id]
        assert client.get("/api/search", params={"q": "NOT-1", "type": "jot"}).json()["jot_results"] == []
        assert client.get("/api/notes", params={"q": "NOT-1"}).json()["page"]["total"] == 1
        assert client.get("/api/notes", params={"q": "NOT-9"}).json()["page"]["total"] == 0

        entry = client.get("/api/entries/not-1").json()
        assert entry == {"code": "NOT-1", "kind": "note", "id": note_id, "title": "Eigenwerte",
                         "course_id": course_id, "url": f"/notes?id={note_id}"}
        assert client.get("/api/entries/JOT-1").json()["url"] == f"/jots#jot-{jot['id']}"
        assert client.get("/api/entries/JOT-2").status_code == 404
        assert client.get("/api/entries/keine").status_code == 404

        assert client.post(f"/api/notes/{note_id}/trash").status_code == 200
        assert client.get("/api/entries/NOT-1").status_code == 404
        assert client.get("/api/search", params={"q": "NOT-1"}).json()["note_results"] == []
        # A bare type filter must not bring trashed pages back either.
        for params in ({"q": "type:note"}, {"q": "NOT-1", "type": "note"}):
            assert client.get("/api/search", params=params).json()["note_results"] == []


def test_note_list_sorts_by_title_course_and_date_and_shows_a_preview(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        other = Course(source="moodle", source_id="2", name="Algorithmen")
        session.add(other)
        session.commit()
        other_id = other.id
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        new_note(client, course_id, "Übung", "Zeile eins\n\nZeile zwei")
        new_note(client, other_id, "vektoren", "Wort " * 80)
        new_note(client, course_id, "Analysis")

        def titles(**params):
            return [item["title"] for item in client.get("/api/notes", params=params).json()["notes"]]

        assert titles() == ["Analysis", "vektoren", "Übung"]
        assert titles(sort="updated", order="asc") == ["Übung", "vektoren", "Analysis"]
        assert titles(sort="title", order="asc") == ["Analysis", "Übung", "vektoren"]
        assert titles(sort="title", order="desc") == ["vektoren", "Übung", "Analysis"]
        assert titles(sort="course", order="asc")[0] == "vektoren"
        assert client.get("/api/notes", params={"sort": "id"}).status_code == 422

        previews = {item["title"]: item["preview"] for item in client.get("/api/notes").json()["notes"]}
        assert previews["Übung"] == "Zeile eins Zeile zwei"
        assert previews["Analysis"] == ""
        assert previews["vektoren"].endswith("…") and len(previews["vektoren"]) <= 181
