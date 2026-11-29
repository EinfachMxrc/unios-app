# SPDX-License-Identifier: AGPL-3.0-or-later

"""A quick note can be marked as worked into a note, listed by status and opened again."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.catalog.service import week_start
from app.db.models import Course, Jot
from app.db.trash import INCLUDE_TRASHED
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


def capture(client, body: str, created: datetime | None = None, **extra) -> dict:
    response = client.post("/api/jots", json={
        "id": str(uuid4()), "kind": "thought", "body": body,
        "created_at": (created or datetime.now(UTC)).isoformat(), **extra})
    assert response.status_code == 200, response.text
    return response.json()


def test_the_week_starts_on_monday_in_local_time():
    zone = ZoneInfo("Europe/Berlin")
    # Monday 00:30 in Berlin is still Sunday in UTC; the week has already begun.
    assert week_start(zone, datetime(2026, 10, 4, 22, 30, tzinfo=UTC)) == datetime(2026, 10, 4, 22, 0)
    assert week_start(zone, datetime(2026, 10, 4, 21, 30, tzinfo=UTC)) == datetime(2026, 9, 27, 22, 0)
    # Across the end of daylight saving time the local midnight keeps its own offset.
    assert week_start(zone, datetime(2026, 10, 27, 12, 0, tzinfo=UTC)) == datetime(2026, 10, 25, 23, 0)


def test_status_filters_counts_and_reopening(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        note_id = create_note(session, settings, course_id=course_id, resource_id=None,
                              title="Matrizen", body="Grundlagen").id
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        old = capture(client, "Alter Gedanke", datetime.now(UTC) - timedelta(days=21), course_id=course_id)
        fresh = capture(client, "Neuer Gedanke")

        def listed(**params):
            payload = client.get("/api/jots", params=params).json()
            return [item["id"] for item in payload["jots"]], payload["counts"]

        assert listed() == ([fresh["id"], old["id"]], {"open": 2, "incorporated": 0, "week": 1, "all": 2})
        assert listed(preset="week")[0] == [fresh["id"]]

        marked = client.patch(f"/api/jots/{old['id']}/status", json={"incorporated": True, "note_id": note_id})
        assert marked.status_code == 200, marked.text
        data = marked.json()
        assert data["incorporated_at"] and data["incorporated_note_id"] == note_id
        # Marking changes the status only.
        assert (data["body"], data["course_id"], data["note_id"]) == ("Alter Gedanke", course_id, None)
        again = client.patch(f"/api/jots/{old['id']}/status", json={"incorporated": True, "note_id": note_id})
        assert again.json()["incorporated_at"] == data["incorporated_at"]

        assert listed(preset="open") == ([fresh["id"]], {"open": 1, "incorporated": 1, "week": 1, "all": 2})
        assert listed(preset="incorporated")[0] == [old["id"]]
        assert listed(preset="all")[0] == [fresh["id"], old["id"]]
        assert listed(course_id=course_id)[1] == {"open": 0, "incorporated": 1, "week": 0, "all": 1}
        # A direct link shows its entry whatever the selected status is.
        assert listed(preset="open", jot_id=old["id"])[0] == [old["id"]]
        assert client.get("/api/jots", params={"preset": "done"}).status_code == 422

        reopened = client.patch(f"/api/jots/{old['id']}/status", json={"incorporated": False})
        assert reopened.json()["incorporated_at"] is None
        assert reopened.json()["incorporated_note_id"] is None
        assert listed(preset="incorporated")[0] == []


def test_status_needs_an_existing_entry_and_note(settings, factory, coordinator):
    course_id = prepare(factory)
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        jot = capture(client, "Gedanke")
        path = f"/api/jots/{jot['id']}/status"
        assert client.patch(path, json={"incorporated": True}).status_code == 400
        assert client.patch(path, json={"incorporated": True, "note_id": str(uuid4())}).status_code == 404
        assert client.patch(path, json={"incorporated": True, "note_id": "keine"}).status_code == 422
        assert client.patch(f"/api/jots/{uuid4()}/status", json={"incorporated": False}).status_code == 404
        assert client.patch(path, json={"incorporated": False},
                            headers={"origin": "https://example.invalid"}).status_code == 403
        with factory() as session:
            note_id = create_note(session, settings, course_id=course_id, resource_id=None,
                                  title="Weg", body="").id
        assert client.post(f"/api/notes/{note_id}/trash").status_code == 200
        assert client.patch(path, json={"incorporated": True, "note_id": note_id}).status_code == 404


def test_erasing_the_note_opens_its_quick_notes_again(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        note_id = create_note(session, settings, course_id=course_id, resource_id=None,
                              title="Ziel", body="").id
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        kept = capture(client, "Bleibt sichtbar")
        trashed = capture(client, "Liegt im Papierkorb")
        for jot in (kept, trashed):
            assert client.patch(f"/api/jots/{jot['id']}/status",
                                json={"incorporated": True, "note_id": note_id}).status_code == 200
        assert client.post(f"/api/jots/{trashed['id']}/trash").status_code == 200
        # Trashing the note can be undone, so the status stays.
        assert client.post(f"/api/notes/{note_id}/trash").status_code == 200
        assert client.get("/api/jots", params={"preset": "incorporated"}).json()["counts"]["incorporated"] == 1
        assert client.delete(f"/api/trash/note/{note_id}").status_code in {200, 204}
        assert client.get("/api/jots").json()["counts"] == {"open": 1, "incorporated": 0, "week": 1, "all": 1}
    with factory() as session:
        hidden = session.get(Jot, trashed["id"], execution_options=INCLUDE_TRASHED)
        assert hidden is not None and hidden.incorporated_at is None and hidden.incorporated_note_id is None
