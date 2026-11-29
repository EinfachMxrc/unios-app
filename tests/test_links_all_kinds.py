# SPDX-License-Identifier: AGPL-3.0-or-later

"""Every kind of study entry can be linked, and shows what it already belongs to."""

from datetime import UTC, date, datetime
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.models import (
    Assignment,
    Course,
    Deadline,
    InboxClip,
    Jot,
    LinkEdge,
    Note,
    Resource,
    ResourceVersion,
    Task,
    VoiceMemo,
)
from app.main import create_app

NOW = datetime(2026, 11, 25, 12, tzinfo=UTC)


def seed(factory) -> dict[str, str]:
    with factory() as session:
        course = Course(source="fixture", source_id="all", name="Lineare Algebra")
        session.add(course)
        session.flush()
        resource = Resource(source="fixture", source_key="all-r", course_id=course.id, kind="file",
                            name="Matrix Skript", url="https://example.invalid/skript")
        assignment = Assignment(source="fixture", source_key="all-a", course_id=course.id, title="Matrix Blatt")
        session.add_all([resource, assignment])
        session.flush()
        version = ResourceVersion(resource_id=resource.id, version=1, relative_path="uni/skript.pdf",
                                  sha256="0" * 64, size=1, mime_type="application/pdf")
        note = Note(id=str(uuid4()), course_id=course.id, resource_id=resource.id, title="Matrix Notiz",
                    current_revision=1)
        task = Task(id=str(uuid4()), title="Matrix wiederholen", due_on=date(2026, 11, 30), course_id=course.id)
        deadline = Deadline(source="fixture", source_key="all-d", course_id=course.id,
                            assignment_id=assignment.id, title="Matrix Abgabe", due_at=NOW)
        free = Deadline(source="fixture", source_key="all-f", title="Matrix Anmeldung", due_at=NOW)
        clip = InboxClip(id=str(uuid4()), kind="link", title="Matrix Video")
        session.add_all([version, note, task, deadline, free, clip])
        session.flush()
        jot = Jot(id=str(uuid4()), kind="idea", body="Matrix Idee", note_id=note.id, created_at=NOW,
                  updated_at=NOW)
        session.add(jot)
        session.flush()
        memo = VoiceMemo(id=str(uuid4()), title="Matrix Memo", jot_id=jot.id, relative_path="voice/memo.webm",
                         mime_type="audio/webm", size=1)
        session.add(memo)
        session.commit()
        return {"course": str(course.id), "resource": str(resource.id), "assignment": str(assignment.id),
                "note": note.id, "task": task.id, "deadline": str(deadline.id), "free": str(free.id),
                "clip": clip.id, "jot": jot.id, "voice_memo": memo.id}


def client_for(settings, factory, coordinator):
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def test_personal_tasks_deadlines_memos_and_clips_are_linkable(settings, factory, coordinator):
    ids = seed(factory)
    with client_for(settings, factory, coordinator) as client:
        found = {item["type"]: item for item in
                 client.get("/api/links/candidates", params={"q": "Matrix"}).json()}
        assert {"task", "deadline", "voice_memo", "clip", "note", "resource", "jot"} <= set(found)
        assert found["task"]["url"] == f"/tasks/{ids['task']}"
        assert found["task"]["context"] == "Lineare Algebra"
        assert found["clip"]["url"] == f"/inbox#clip-{ids['clip']}"
        assert found["voice_memo"]["url"] == f"/voice#memo-{ids['voice_memo']}"
        for kind in ("deadline", "voice_memo", "clip", "note"):
            made = client.post("/api/links", json={"from_type": "task", "from_id": ids["task"],
                                                   "to_type": kind, "to_id": ids[kind]})
            assert made.status_code == 200, made.text
        assert len(client.get(f"/api/links/task/{ids['task']}").json()) == 4
        assert client.get(f"/api/links/clip/{ids['clip']}").json()[0]["target"]["id"] == ids["task"]


def test_deadline_without_assignment_opens_the_deadline_list(settings, factory, coordinator):
    ids = seed(factory)
    with client_for(settings, factory, coordinator) as client:
        free = client.get(f"/api/links/targets/deadline/{ids['free']}").json()
        bound = client.get(f"/api/links/targets/deadline/{ids['deadline']}").json()
    assert free["url"] == f"/deadlines#deadline-{ids['free']}"
    assert bound["url"] == f"/courses/{ids['course']}#assignment-{ids['assignment']}"


def test_context_lists_parents_and_what_grew_out_of_an_entry(settings, factory, coordinator):
    ids = seed(factory)

    def relations(client, kind):
        response = client.get(f"/api/links/{kind}/{ids[kind]}/context")
        assert response.status_code == 200, response.text
        return {(item["relation"], item["target"]["id"]) for item in response.json()}

    with client_for(settings, factory, coordinator) as client:
        assert relations(client, "note") == {
            ("course", ids["course"]), ("resource", ids["resource"]), ("jot", ids["jot"])}
        assert relations(client, "resource") == {("course", ids["course"]), ("note", ids["note"])}
        assert relations(client, "assignment") == {("course", ids["course"]), ("deadline", ids["deadline"])}
        assert relations(client, "task") == {("course", ids["course"])}
        assert relations(client, "voice_memo") == {("jot", ids["jot"])}
        assert relations(client, "course") == set()
        assert client.get("/api/links/note/missing/context").status_code == 404


def test_trashed_entries_leave_links_and_context_until_erased(settings, factory, coordinator):
    ids = seed(factory)
    with client_for(settings, factory, coordinator) as client:
        made = client.post("/api/links", json={"from_type": "task", "from_id": ids["task"],
                                               "to_type": "note", "to_id": ids["note"]})
        assert made.status_code == 200, made.text
        with factory() as session:
            session.get(Jot, ids["jot"]).deleted_at = NOW
            session.commit()
        context = client.get(f"/api/links/note/{ids['note']}/context").json()
        assert "jot" not in {item["relation"] for item in context}
        assert client.post(f"/api/tasks/{ids['task']}/trash").status_code == 200
        assert client.get(f"/api/links/note/{ids['note']}").json() == []
        assert client.get(f"/api/links/task/{ids['task']}").status_code == 404
        assert client.post(f"/api/trash/task/{ids['task']}/restore").status_code == 200
        assert len(client.get(f"/api/links/note/{ids['note']}").json()) == 1
        assert client.post(f"/api/tasks/{ids['task']}/trash").status_code == 200
        assert client.delete(f"/api/trash/task/{ids['task']}").status_code in {200, 204}
    with factory() as session:
        assert session.scalars(select(LinkEdge)).all() == []
