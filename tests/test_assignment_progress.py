# SPDX-License-Identifier: AGPL-3.0-or-later

"""The personal hand-in status: Moodle presets it, the student owns it."""

from datetime import timedelta
from pathlib import Path
from typing import Literal

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.assignments.progress import Choice, confirmed, effective
from app.db.models import Assignment, AssignmentSubmission, Course, utc_now
from app.db.session import make_engine
from app.export.repository import TABLES
from app.main import create_app
from app.submissions.service import SubmissionCheck, save_check


def prepare(factory) -> int:
    with factory() as session:
        course = Course(source="fixture", source_id="1", name="Mathematik")
        session.add(course)
        session.flush()
        assignment = Assignment(source="fixture", source_key="blatt", course_id=course.id, title="Blatt 1")
        session.add(assignment)
        session.commit()
        return assignment.id


def client_for(settings, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def checked(settings, assignment_id: int, status: Literal["submitted", "graded"], minutes: int = 0) -> None:
    save_check(settings, SubmissionCheck(assignment_id=assignment_id, status=status,
                                         checked_at=utc_now() + timedelta(minutes=minutes)))


@pytest.mark.parametrize(("choice", "moodle", "expected"), [
    (None, None, ("not_started", "default")),
    (None, "draft", ("not_started", "default")),
    (None, "unclear", ("not_started", "default")),
    (None, "submitted", ("submitted", "moodle")),
    (None, "graded", ("graded", "moodle")),
    (Choice("in_progress", None), "submitted", ("submitted", "moodle")),
    (Choice("in_progress", "submitted"), "submitted", ("in_progress", "own")),
    (Choice("in_progress", "submitted"), "graded", ("graded", "moodle")),
    (Choice("graded", None), "submitted", ("graded", "own")),
    (Choice("submitted", None), "none", ("submitted", "own")),
])
def test_moodle_only_moves_a_status_forward_with_news(choice, moodle, expected):
    assert effective(choice, confirmed(moodle)) == expected


def test_a_confirmed_moodle_submission_presets_the_status_until_the_student_decides(settings, factory, coordinator):
    assignment_id = prepare(factory)
    path = f"/api/assignments/{assignment_id}/progress"
    with client_for(settings, coordinator) as client:
        assert client.get(path).json()["status"] == "not_started"
        checked(settings, assignment_id, "submitted")
        preset = client.get(path).json()
        assert (preset["status"], preset["origin"], preset["revision"]) == ("submitted", "moodle", 0)
        own = client.put(path, json={"status": "in_progress", "expected_revision": 0})
        assert own.status_code == 200, own.text
        assert (own.json()["status"], own.json()["origin"], own.json()["revision"]) == ("in_progress", "own", 1)
        # A repeated check with the same news changes nothing; a grade is news.
        checked(settings, assignment_id, "submitted", minutes=1)
        assert client.get(path).json()["status"] == "in_progress"
        checked(settings, assignment_id, "graded", minutes=2)
        assert client.get(path).json()["status"] == "graded"


def test_synced_moodle_status_is_shared_by_progress_courses_and_deadlines(settings, factory, coordinator):
    assignment_id = prepare(factory)
    with factory() as session:
        assignment = session.get(Assignment, assignment_id)
        assert assignment is not None
        course_id = assignment.course_id
        session.add(AssignmentSubmission(assignment_id=assignment_id, status="submitted", checked_at=utc_now()))
        session.commit()

    with client_for(settings, coordinator) as client:
        path = f"/api/assignments/{assignment_id}/progress"
        summary = f"/api/courses/{course_id}/summary"

        def deadline_group() -> str:
            groups = client.get("/api/deadlines/overview").json()["groups"]
            return next(group["id"] for group in groups
                        if any(item["assignment_id"] == assignment_id for item in group["items"]))

        assert client.get(path).json()["status"] == "submitted"
        assert client.get(summary).json()["assignments"][0]["state"] == "done"
        assert deadline_group() == "done"
        own = client.put(path, json={"status": "in_progress", "expected_revision": 0})
        assert own.json()["status"] == "in_progress"
        assert client.get(summary).json()["assignments"][0]["state"] == "open"
        assert deadline_group() == "no_date"


def test_stale_edits_and_unknown_assignments_are_rejected(settings, factory, coordinator):
    assignment_id = prepare(factory)
    path = f"/api/assignments/{assignment_id}/progress"
    with client_for(settings, coordinator) as client:
        assert client.put(path, json={"status": "in_progress", "expected_revision": 0}).status_code == 200
        assert client.put(path, json={"status": "graded", "expected_revision": 0}).status_code == 409
        assert client.put(path, json={"status": "graded", "expected_revision": 7}).status_code == 409
        assert client.put(path, json={"status": "submitted", "expected_revision": 1}).json()["revision"] == 2
        assert client.put(path, json={"status": "finished", "expected_revision": 2}).status_code == 422
        assert client.get("/api/assignments/999/progress").status_code == 404
        assert client.put("/api/assignments/999/progress",
                          json={"status": "graded", "expected_revision": 0}).status_code == 404


def test_the_assignment_property_follows_and_cannot_be_changed_beside_it(settings, factory, coordinator):
    assignment_id = prepare(factory)
    properties = f"/api/metadata/assignment/{assignment_id}"
    with client_for(settings, coordinator) as client:
        client.put(f"/api/assignments/{assignment_id}/progress",
                   json={"status": "in_progress", "expected_revision": 0})
        mirrored = client.get(properties).json()
        assert (mirrored["workflow_status"], mirrored["revision"]) == ("working", 1)
        tagged = {"tags": ["blatt"], "workflow_status": "working", "expected_revision": 1}
        assert client.put(properties, json=tagged).status_code == 200
        bypass = {"tags": ["blatt"], "workflow_status": "done", "expected_revision": 2}
        assert client.put(properties, json=bypass).status_code == 422
        client.put(f"/api/assignments/{assignment_id}/progress",
                   json={"status": "submitted", "expected_revision": 1})
        kept = client.get(properties).json()
        assert (kept["workflow_status"], kept["tags"]) == ("done", ["blatt"])


def test_the_status_is_part_of_the_personal_export():
    assert TABLES["assignment_progress"] == "assignment_progress"


def test_upgrade_carries_the_earlier_personal_states_over(settings, coordinator):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, "ffa1b7c3d9e4")
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO courses(id,source,source_id,name,is_active,download_other_groups) "
                                "VALUES(1,'fixture','1','Mathematik',1,0)"))
        for identifier in (1, 2, 3, 4):
            connection.execute(text(
                "INSERT INTO assignments(id,source,source_key,course_id,title,description,due_note,delivery,"
                "due_origin,due_override,last_seen_at,removed_upstream) VALUES(:id,'fixture',:key,1,'Blatt','','',"
                "'unknown','unknown',0,'2026-11-01 00:00:00',0)"), {"id": identifier, "key": str(identifier)})
        for object_type, object_id, status in (("assignment", "1", "open"), ("assignment", "2", "working"),
                                               ("assignment", "3", "done"), ("assignment", "4", None),
                                               ("assignment", "99", "done"), ("deadline", "1", "done")):
            connection.execute(text(
                "INSERT INTO object_metadata(object_type,object_id,tags,workflow_status,revision,updated_at) "
                "VALUES(:type,:id,'[]',:status,1,'2026-11-01 00:00:00')"),
                {"type": object_type, "id": object_id, "status": status})
    engine.dispose()
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        rows = connection.execute(text(
            "SELECT assignment_id,status,evidence,revision FROM assignment_progress ORDER BY assignment_id")).all()
        assert [tuple(row) for row in rows] == [
            (1, "not_started", None, 1), (2, "in_progress", None, 1), (3, "submitted", None, 1)]
        assert connection.execute(text("SELECT count(*) FROM object_metadata")).scalar_one() == 6
    engine.dispose()
