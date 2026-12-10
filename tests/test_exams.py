# SPDX-License-Identifier: AGPL-3.0-or-later

"""The exam timeline: manual and portal exams, study status, linked decks and planned blocks."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.calendar.feed import build_calendar
from app.cycles.repository import CycleRepository
from app.db.models import (
    Course,
    Exam,
    ExamRegistration,
    LearningTopic,
    StudyBlockSuggestion,
    StudyCycle,
    utc_now,
)
from app.db.trash import INCLUDE_TRASHED
from app.export.repository import TABLES
from app.learning.blocks import suggest_blocks
from app.main import create_app


def client_for(settings, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def prepare(factory) -> tuple[int, int]:
    with factory() as session:
        course = Course(source="fixture", source_id="c1", name="Erfundene Programmierung")
        session.add(course)
        session.flush()
        topic = LearningTopic(course_id=course.id, slug="schleifen", name="Schleifen")
        session.add(topic)
        session.commit()
        return course.id, topic.id


def create(client: TestClient, title: str, days: int | None, **extra) -> dict:
    moment = None if days is None else (datetime.now(UTC) + timedelta(days=days)).isoformat()
    response = client.post("/api/exams", json={"id": str(uuid4()), "title": title, "exam_at": moment, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def test_timeline_orders_exams_and_names_the_next_open_one(settings, factory, coordinator):
    course_id, _ = prepare(factory)
    with client_for(settings, coordinator) as client:
        create(client, "Ohne Termin", None)
        later = create(client, "Später", 40, course_id=course_id)
        past = create(client, "Vorbei", -10)
        finished = create(client, "Schon erledigt", 3, status="done")
        soon = create(client, "Bald", 12, course_id=course_id, location="  Raum   2.04 ")
        overview = client.get("/api/exams").json()

    assert [item["title"] for item in overview["exams"]] == [
        "Vorbei", "Schon erledigt", "Bald", "Später", "Ohne Termin"]
    assert overview["next_exam_id"] == soon["id"]
    assert finished["id"] != overview["next_exam_id"]
    assert (soon["days_until"], soon["is_past"], soon["location"]) == (12, False, "Raum 2.04")
    assert (soon["source"], soon["course_name"], soon["status"]) == ("manual", "Erfundene Programmierung", "upcoming")
    assert past["is_past"] is True and past["days_until"] == -10
    assert later["decks"] == [] and later["blocks"] == [] and later["grade"] is None


def test_creating_is_repeatable_and_input_is_checked(settings, factory, coordinator):
    prepare(factory)
    payload = {"id": str(uuid4()), "title": " Klausur  Eins ", "exam_at": "2027-02-01T09:00:00+01:00"}
    with client_for(settings, coordinator) as client:
        first = client.post("/api/exams", json=payload)
        again = client.post("/api/exams", json=payload)
        changed = client.post("/api/exams", json={**payload, "title": "Andere"})
        blank = client.post("/api/exams", json={"id": str(uuid4()), "title": "   "})
        unknown = client.post("/api/exams", json={"id": str(uuid4()), "title": "X", "course_id": 999})
        naive = client.post("/api/exams", json={"id": str(uuid4()), "title": "X",
                                                "exam_at": "2027-02-01T09:00:00"})
        listing = client.get("/api/exams").json()["exams"]

    assert (first.status_code, again.status_code) == (201, 201)
    assert first.json()["id"] == again.json()["id"]
    assert first.json()["title"] == "Klausur Eins"
    assert datetime.fromisoformat(first.json()["exam_at"]) == datetime(2027, 2, 1, 8, tzinfo=UTC)
    assert changed.status_code == 409
    assert (blank.status_code, unknown.status_code, naive.status_code) == (400, 400, 400)
    assert len(listing) == 1


def test_changes_need_the_current_revision(settings, factory, coordinator):
    with client_for(settings, coordinator) as client:
        exam = create(client, "Klausur", 20)
        updated = client.patch(f"/api/exams/{exam['id']}",
                               json={"expected_revision": 1, "status": "learning", "exam_at": None})
        stale = client.patch(f"/api/exams/{exam['id']}", json={"expected_revision": 1, "status": "done"})
        missing = client.patch("/api/exams/999", json={"expected_revision": 1, "status": "done"})

    assert updated.status_code == 200, updated.text
    assert (updated.json()["status"], updated.json()["exam_at"], updated.json()["revision"]) == ("learning", None, 2)
    assert stale.status_code == 409
    assert missing.status_code == 404


def test_portal_exams_keep_portal_title_and_date_but_accept_own_fields(settings, factory, coordinator):
    course_id, _ = prepare(factory)
    with factory() as session:
        exam = Exam(source_key="primuss:abc", title="Portalprüfung",
                    exam_at=datetime.now(UTC) + timedelta(days=9))
        session.add(exam)
        session.flush()
        session.add(ExamRegistration(exam_id=exam.id, status="registered", checked_at=utc_now(),
                                     screenshot_path="portal-proofs/primuss/20261001T100000Z-aa.png"))
        session.commit()
        exam_id = exam.id
    url = f"/api/exams/{exam_id}"
    with client_for(settings, coordinator) as client:
        shown = client.get("/api/exams").json()["exams"][0]
        title = client.patch(url, json={"expected_revision": 1, "title": "Eigener Titel"})
        date = client.patch(url, json={"expected_revision": 1, "exam_at": None})
        archive = client.post(f"{url}/archive", json={"expected_revision": 1})
        own = client.patch(url, json={"expected_revision": 1, "course_id": course_id, "status": "learning",
                                      "location": "Aula"})

    assert shown["source"] == "primuss"
    assert shown["registration"]["status"] == "registered"
    assert shown["registration"]["proof_id"] == "20261001T100000Z-aa"
    assert (title.status_code, date.status_code, archive.status_code) == (403, 403, 403)
    assert own.status_code == 200
    assert (own.json()["course_id"], own.json()["location"], own.json()["title"]) == (course_id, "Aula",
                                                                                    "Portalprüfung")


def test_archived_exams_disappear_everywhere_and_come_back(settings, factory, coordinator):
    with client_for(settings, coordinator) as client:
        exam = create(client, "Fällt aus", 15)
        archived = client.post(f"/api/exams/{exam['id']}/archive", json={"expected_revision": 1})
        hidden = client.get("/api/exams").json()
        listed = client.get("/api/exams?include_archived=true").json()
        edit = client.patch(f"/api/exams/{exam['id']}", json={"expected_revision": 2, "status": "done"})
        with factory() as session:
            assert session.scalars(select(Exam)).all() == []
            assert session.scalars(select(Exam).execution_options(**INCLUDE_TRASHED)).all()
            assert b"F\xc3\xa4llt aus" not in build_calendar(session, settings)
        restored = client.post(f"/api/exams/{exam['id']}/restore", json={"expected_revision": 2})
        back = client.get("/api/exams").json()

    assert archived.status_code == 200 and archived.json()["archived_at"]
    assert hidden["exams"] == [] and hidden["next_exam_id"] is None
    assert listed["exams"][0]["archived_at"] and listed["next_exam_id"] is None
    assert edit.status_code == 404
    assert restored.status_code == 200 and restored.json()["archived_at"] is None
    assert back["next_exam_id"] == exam["id"]


def test_decks_replace_the_previous_choice(settings, factory, coordinator):
    with client_for(settings, coordinator) as client:
        exam = create(client, "Klausur", 20)
        url = f"/api/exams/{exam['id']}/decks"
        linked = client.put(url, json={"expected_revision": 1, "decks": [
            {"deck_id": 1_700_000_000_002, "name": "Uni::Zwei"},
            {"deck_id": 1_700_000_000_001, "name": "Uni::Eins"},
            {"deck_id": 1_700_000_000_001, "name": "Uni::Eins"}]})
        stale = client.put(url, json={"expected_revision": 1, "decks": []})
        cleared = client.put(url, json={"expected_revision": 2, "decks": []})

    assert [deck["name"] for deck in linked.json()["decks"]] == ["Uni::Eins", "Uni::Zwei"]
    assert linked.json()["decks"][0]["deck_id"] == 1_700_000_000_001
    assert stale.status_code == 409
    assert cleared.json()["decks"] == [] and cleared.json()["revision"] == 3


def test_planned_blocks_belong_to_the_course_and_stay_rejected(settings, factory, coordinator):
    course_id, topic_id = prepare(factory)
    with factory() as session:
        other = Course(source="fixture", source_id="c2", name="Anderer Kurs")
        session.add(other)
        session.flush()
        foreign = LearningTopic(course_id=other.id, slug="fremd", name="Fremd")
        session.add(foreign)
        session.commit()
        foreign_id = foreign.id
    start = (datetime.now(UTC) + timedelta(days=2)).replace(microsecond=0)
    block = {"topic_id": topic_id, "starts_at": start.isoformat(), "duration_minutes": 45}
    with client_for(settings, coordinator) as client:
        loose = create(client, "Ohne Kurs", 20)
        exam = create(client, "Klausur", 20, course_id=course_id)
        url = f"/api/exams/{exam['id']}/blocks"
        without_course = client.post(f"/api/exams/{loose['id']}/blocks", json=block)
        wrong_topic = client.post(url, json={**block, "topic_id": foreign_id})
        too_late = client.post(url, json={**block, "starts_at": (start + timedelta(days=60)).isoformat()})
        in_past = client.post(url, json={**block, "starts_at": (start - timedelta(days=30)).isoformat()})
        planned = client.post(url, json=block)
        repeated = client.post(url, json=block)
        clash = client.post(url, json={**block, "starts_at": (start + timedelta(days=1)).isoformat()})
        block_id = planned.json()["blocks"][0]["id"]
        removed = client.post(f"{url}/{block_id}/remove")
        twice = client.post(f"{url}/{block_id}/remove")

    assert (without_course.status_code, wrong_topic.status_code) == (400, 400)
    assert (too_late.status_code, in_past.status_code) == (400, 400)
    assert planned.status_code == 201, planned.text
    assert [(item["topic"], item["status"]) for item in planned.json()["blocks"]] == [("Schleifen", "accepted")]
    assert repeated.status_code == 201 and len(repeated.json()["blocks"]) == 1
    assert clash.status_code == 409
    assert removed.json()["blocks"] == [] and twice.status_code == 404
    with factory() as session:
        assert session.scalar(select(StudyBlockSuggestion.status)) == "rejected"


def test_a_finished_exam_gets_no_study_suggestions(settings, factory, coordinator):
    course_id, topic_id = prepare(factory)
    with client_for(settings, coordinator) as client:
        exam = create(client, "Klausur", 5, course_id=course_id)
        with factory() as session:
            session.add(StudyBlockSuggestion(exam_id=exam["id"], topic_id=topic_id, duration_minutes=45,
                                             starts_at=utc_now() + timedelta(days=1), status="proposed"))
            session.commit()
        done = client.patch(f"/api/exams/{exam['id']}", json={"expected_revision": 1, "status": "done"})

    assert done.json()["blocks"] == []
    with factory() as session:
        suggest_blocks(session, settings, utc_now())
        assert session.scalars(select(StudyBlockSuggestion)).all() == []


def test_a_finished_exam_hides_open_study_phases_but_keeps_accepted_ones(settings, factory, coordinator):
    course_id, topic_id = prepare(factory)
    with client_for(settings, coordinator) as client:
        exam = create(client, "Klausur", 20, course_id=course_id)
        now = utc_now()
        with factory() as session:
            for phase, status in (("repeat", "proposed"), ("practice", "accepted")):
                session.add(StudyCycle(exam_id=exam["id"], phase=phase, starts_at=now, status=status,
                                       ends_at=now + timedelta(days=2), topic_ids=[topic_id],
                                       exam_at_snapshot=now + timedelta(days=20)))
            session.commit()
        client.patch(f"/api/exams/{exam['id']}", json={"expected_revision": 1, "status": "done"})

    assert [row[0].status for row in CycleRepository(factory).rows()] == ["accepted"]


def test_a_read_only_host_refuses_writes(settings, factory, coordinator):
    with client_for(settings, coordinator) as client:
        exam = create(client, "Klausur", 20)
        coordinator.close()
        refused = client.patch(f"/api/exams/{exam['id']}", json={"expected_revision": 1, "status": "done"})
        readable = client.get("/api/exams")

    assert refused.status_code in (409, 423, 503)
    assert readable.status_code == 200


def test_exam_links_and_grade_parts_belong_to_the_personal_export():
    assert TABLES["exam_decks"] == "exam_decks"
    assert TABLES["modules"] == "academic_modules"
    assert TABLES["module_parts"] == "grade_components"
