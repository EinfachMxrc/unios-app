# SPDX-License-Identifier: AGPL-3.0-or-later

"""Every kind of study entry can be pinned and shows up once, resolved, on one list."""

from datetime import UTC, date, datetime
from uuid import uuid4

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, inspect, select, text

from alembic import command
from app.db.models import (
    AssessmentAttempt,
    AssessmentTask,
    Assignment,
    CodingAttempt,
    CodingTask,
    Course,
    Deadline,
    Exam,
    Exercise,
    InboxClip,
    Jot,
    LearningTopic,
    Pin,
    Project,
    Resource,
    ResourceVersion,
    SmartCollection,
    Task,
    VoiceMemo,
)
from app.export.repository import TABLES
from app.learning.merge import merge_topics
from app.main import create_app
from app.notes.store import create_note
from app.pins.service import PIN_KINDS

PINS_REVISION = "ffa2c8d5e1f6"  # pragma: allowlist secret -- public schema ID


def prepare(factory) -> int:
    with factory() as session:
        session.execute(text("CREATE VIRTUAL TABLE IF NOT EXISTS jots_fts USING fts5(jot_id UNINDEXED, body)"))
        session.execute(text("CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(note_id UNINDEXED, title, body)"))
        course = Course(source="moodle", source_id="1", name="Mathematik")
        session.add(course)
        session.commit()
        return course.id


def client_for(settings, factory, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def one_of_each(settings, factory, course_id: int) -> dict[str, str]:
    """An example of every pinnable kind, keyed by kind."""
    now = datetime(2026, 11, 1, 8, tzinfo=UTC)
    with factory() as session:
        resource = Resource(source="moodle", source_key="r1", course_id=course_id, kind="file",
                            name="Skript.pdf", url="")
        topic = LearningTopic(course_id=course_id, slug="matrizen", name="Matrizen")
        assignment = Assignment(source="moodle", source_key="a1", course_id=course_id, title="Blatt 1",
                                due_at=now)
        session.add_all([resource, topic, assignment])
        session.flush()
        session.add(ResourceVersion(resource_id=resource.id, version=1, sha256="0" * 64,
                                    relative_path="uni/Skript.pdf", size=12, mime_type="application/pdf"))
        deadline = Deadline(source="manual", source_key="d1", course_id=course_id, title="Anmeldung",
                            due_at=now)
        exam = Exam(course_id=course_id, source_key="e1", title="Klausur", exam_at=now)
        project = Project(name="Teamprojekt", course_id=course_id)
        exercise = Exercise(topic_id=topic.id, question="Was ist ein Rang?", solution="Dimension des Bildes")
        assessment = AssessmentTask(course_id=course_id, topic_id=topic.id, title="Wahrheitstabelle",
                                    type="truth_table", level=1, payload={})
        coding = CodingTask(course_id=course_id, topic_id=topic.id, title="Stack bauen", template="stack",
                            template_version="1", language="python", difficulty="easy",
                            learning_goal="Stapel verstehen")
        task = Task(id=str(uuid4()), title="Bücher abholen", due_on=date(2026, 11, 3), course_id=course_id)
        jot = Jot(id=str(uuid4()), kind="thought", body="Eigenwerte wiederholen", course_id=course_id)
        collection = SmartCollection(name="Offene Fragen", kind="note", course_id=course_id)
        voice = VoiceMemo(id=str(uuid4()), title="Diktat", course_id=course_id, relative_path="voice/a.webm",
                          mime_type="audio/webm", size=4)
        clip = InboxClip(id=str(uuid4()), kind="web", title="Formelsammlung",
                         url="https://example.invalid/formeln", course_id=None)
        session.add_all([deadline, exam, project, exercise, assessment, coding, task, jot, collection,
                         voice, clip])
        session.flush()
        attempt = AssessmentAttempt(task_id=assessment.id, title="Versuch Tabelle", course_id=course_id,
                                    answer={}, report={})
        coding_attempt = CodingAttempt(task_id=coding.id, course_id=course_id, title="Versuch Stack", files={})
        session.add_all([attempt, coding_attempt])
        session.commit()
        ids = {"course": course_id, "resource": resource.id, "topic": topic.id,
               "assignment": assignment.id, "deadline": deadline.id, "exam": exam.id,
               "project": project.id, "exercise": exercise.id, "assessment_task": assessment.id,
               "assessment_attempt": attempt.id, "coding_task": coding.id,
               "coding_attempt": coding_attempt.id, "task": task.id, "jot": jot.id,
               "collection": collection.id, "voice": voice.id, "clip": clip.id}
    with factory() as session:
        note = create_note(session, settings, course_id=course_id, resource_id=None,
                           title="Mitschrift", body="Heute: Eigenwerte.")
        ids["note"] = note.id
    return {kind: str(value) for kind, value in ids.items()}


def listed(client) -> list[dict]:
    response = client.get("/api/pins")
    assert response.status_code == 200, response.text
    return response.json()["pins"]


def test_every_entry_kind_can_be_pinned_and_resolves_to_a_page(settings, factory, coordinator):
    course_id = prepare(factory)
    entries = one_of_each(settings, factory, course_id)
    assert set(entries) == set(PIN_KINDS)
    with client_for(settings, factory, coordinator) as client:
        for kind, identifier in entries.items():
            pinned = client.put(f"/api/pins/{kind}/{identifier}")
            assert pinned.status_code == 200, f"{kind}: {pinned.text}"
        items = {item["kind"]: item for item in listed(client)}
    assert set(items) == set(PIN_KINDS)
    for kind, item in items.items():
        assert item["id"] == entries[kind]
        assert item["title"], kind
        assert item["url"].startswith(("/", "https://")), kind
        assert item["pinned_at"]
    assert items["note"]["title"] == "Mitschrift"
    assert items["note"]["url"] == f"/notes?id={entries['note']}"
    assert items["resource"]["course_name"] == "Mathematik"
    assert items["resource"]["url"].startswith("/material/")
    assert items["exercise"]["course_id"] == course_id
    assert items["clip"]["course_id"] is None
    assert items["clip"]["url"] == "https://example.invalid/formeln"
    assert items["task"]["due_on"] == "2026-11-03"
    assert items["assignment"]["due_at"].startswith("2026-11-01")


def test_pinning_twice_keeps_one_pin_and_unpinning_is_repeatable(settings, factory, coordinator):
    course_id = prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        first = client.put(f"/api/pins/course/{course_id}").json()
        second = client.put(f"/api/pins/course/{course_id}")
        assert second.status_code == 200
        assert second.json()["pinned_at"] == first["pinned_at"]
        assert len(listed(client)) == 1
        assert client.delete(f"/api/pins/course/{course_id}").status_code == 204
        assert client.delete(f"/api/pins/course/{course_id}").status_code == 204
        assert listed(client) == []


def test_newest_pin_comes_first(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        session.add_all([Task(id="11111111-1111-4111-8111-111111111111", title="Erste"),
                         Task(id="22222222-2222-4222-8222-222222222222", title="Zweite")])
        session.commit()
    with client_for(settings, factory, coordinator) as client:
        client.put("/api/pins/task/11111111-1111-4111-8111-111111111111")
        client.put("/api/pins/course/" + str(course_id))
        client.put("/api/pins/task/22222222-2222-4222-8222-222222222222")
        assert [item["title"] for item in listed(client)] == ["Zweite", "Mathematik", "Erste"]


def test_unknown_missing_and_hidden_entries_cannot_be_pinned(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        other = Resource(source="moodle", source_key="o", course_id=course_id, kind="file", name="Gruppe B",
                         url="", group_category="other_group")
        session.add(other)
        session.commit()
        other_id = other.id
    with client_for(settings, factory, coordinator) as client:
        assert client.put("/api/pins/course/999").status_code == 404
        assert client.put("/api/pins/course/abc").status_code == 404
        assert client.put("/api/pins/note/missing").status_code == 404
        assert client.put(f"/api/pins/resource/{other_id}").status_code == 404
        assert client.put("/api/pins/password/1").status_code == 422
        assert listed(client) == []


def test_trash_hides_a_pin_restore_brings_it_back_and_erase_removes_it(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        note_id = create_note(session, settings, course_id=course_id, resource_id=None,
                              title="Eigenwerte", body="Polynom").id
        jot = Jot(id=str(uuid4()), kind="thought", body="Kurz notiert")
        task = Task(id=str(uuid4()), title="Anmelden")
        session.add_all([jot, task])
        session.execute(text("INSERT INTO jots_fts(jot_id, body) VALUES (:id, :body)"),
                        {"id": jot.id, "body": jot.body})
        session.commit()
        keys = [("note", note_id), ("jot", jot.id), ("task", task.id)]
    with client_for(settings, factory, coordinator) as client:
        for kind, identifier in keys:
            assert client.put(f"/api/pins/{kind}/{identifier}").status_code == 200
            assert client.post(f"/api/{kind}s/{identifier}/trash").status_code == 200
        assert listed(client) == []
        assert client.put(f"/api/pins/note/{note_id}").status_code == 404
        for kind, identifier in keys:
            assert client.post(f"/api/trash/{kind}/{identifier}/restore").status_code == 200
        assert {item["kind"] for item in listed(client)} == {"note", "jot", "task"}
        for kind, identifier in keys:
            client.post(f"/api/{kind}s/{identifier}/trash")
        assert client.delete(f"/api/trash/note/{note_id}").status_code == 204
        assert client.delete("/api/trash").json() == {"erased": 2}
    with factory() as session:
        assert session.scalar(select(func.count()).select_from(Pin)) == 0


def test_merging_topics_moves_the_pin_to_the_surviving_topic(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        source = LearningTopic(course_id=course_id, slug="a", name="Schleifen")
        target = LearningTopic(course_id=course_id, slug="b", name="While-Schleifen")
        session.add_all([source, target])
        session.commit()
        source_id, target_id = source.id, target.id
    with client_for(settings, factory, coordinator) as client:
        client.put(f"/api/pins/topic/{source_id}")
        with factory() as session:
            merge_topics(session, source_id, target_id)
        assert [(item["kind"], item["id"]) for item in listed(client)] == [("topic", str(target_id))]


def test_merging_two_pinned_topics_leaves_one_pin(settings, factory, coordinator):
    course_id = prepare(factory)
    with factory() as session:
        source = LearningTopic(course_id=course_id, slug="a", name="Schleifen")
        target = LearningTopic(course_id=course_id, slug="b", name="While-Schleifen")
        session.add_all([source, target])
        session.commit()
        source_id, target_id = source.id, target.id
    with client_for(settings, factory, coordinator) as client:
        client.put(f"/api/pins/topic/{source_id}")
        client.put(f"/api/pins/topic/{target_id}")
        with factory() as session:
            merge_topics(session, source_id, target_id)
        assert [item["id"] for item in listed(client)] == [str(target_id)]


def test_standby_devices_cannot_change_pins(settings, factory, coordinator):
    course_id = prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        coordinator.close()
        assert client.put(f"/api/pins/course/{course_id}").status_code == 423
        assert client.delete(f"/api/pins/course/{course_id}").status_code == 423


def test_pins_belong_to_the_personal_export():
    assert TABLES["pins"] == "pins"


def test_the_pins_migration_creates_and_removes_the_table(settings, coordinator):
    config = Config("alembic.ini")
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    script = ScriptDirectory.from_config(config)
    revision = script.get_revision(PINS_REVISION)
    assert revision.down_revision == "ffa1b7c3d9e4"  # pragma: allowlist secret
    command.upgrade(config, revision.revision)
    engine = create_engine(settings.database_url)
    try:
        columns = {column["name"] for column in inspect(engine).get_columns("pins")}
        assert columns == {"id", "object_type", "object_id", "created_at"}
        command.downgrade(config, revision.down_revision)
        assert "pins" not in inspect(engine).get_table_names()
    finally:
        engine.dispose()
