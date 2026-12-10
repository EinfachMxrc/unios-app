# SPDX-License-Identifier: AGPL-3.0-or-later

"""Weighted parts of a module, course links and semester averages."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.models import AcademicModule, Course, Exam, GradeComponent, Semester
from app.grades.calculation import part_shares
from app.main import create_app


def client_for(settings, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def prepare(factory) -> tuple[int, int, int, int]:
    with factory() as session:
        old = Semester(name="Erfundenes Sommersemester", starts_at=datetime(2026, 3, 1, tzinfo=UTC))
        current = Semester(name="Erfundenes Wintersemester", is_current=True,
                           starts_at=datetime(2026, 10, 1, tzinfo=UTC))
        course = Course(source="fixture", source_id="c1", name="Erfundene Mathematik")
        session.add_all([old, current, course])
        session.flush()
        exam = Exam(source_key="manual:fixture", title="Erfundene Klausur", course_id=course.id,
                    exam_at=datetime(2027, 2, 1, 9, tzinfo=UTC))
        session.add(exam)
        session.commit()
        return old.id, current.id, course.id, exam.id


def module(client: TestClient, **values) -> dict:
    response = client.post("/api/grades", json={"title": "Erfundenes Modul", "ects": "5",
                                                "status": "open", **values})
    assert response.status_code == 201, response.text
    return response.json()


def test_open_weights_split_the_rest_and_missing_weight_stays_open():
    shares, interim, graded = part_shares([(6000, 130), (None, None), (None, 230)])
    assert [round(float(value), 2) for value in shares] == [0.6, 0.2, 0.2]
    assert interim == "1.55" and round(float(graded), 2) == 0.8

    shares, interim, graded = part_shares([(3000, 200)])
    assert [float(value) for value in shares] == [0.3]
    assert interim == "2.00" and float(graded) == 0.3

    shares, interim, _ = part_shares([(8000, 100), (8000, 300), (None, 400)])
    assert [float(value) for value in shares] == [0.5, 0.5, 0.0]
    assert interim == "2.00"

    assert part_shares([]) == ([], None, 0)


def test_parts_are_weighted_versioned_and_removable(settings, factory, coordinator):
    _, current_id, course_id, exam_id = prepare(factory)
    with client_for(settings, coordinator) as client:
        item = module(client, semester_id=current_id, course_id=course_id)
        assert (item["course_name"], item["components"], item["interim_grade"]) == ("Erfundene Mathematik", [], None)
        base = f"/api/grades/{item['id']}/components"
        first = client.post(base, json={"title": "Klausur", "weight": "70", "exam_id": exam_id})
        assert first.status_code == 201, first.text
        second = client.post(base, json={"title": "Projekt", "grade": "1.0"}).json()
        assert [(part["title"], part["share"]) for part in second["components"]] == [
            ("Klausur", "70.00"), ("Projekt", "30.00")]
        assert (second["interim_grade"], second["graded_share"], second["entered_weight"]) == ("1.00", "30.00", "70.00")
        assert second["grade"] is None, "an interim grade is never stored as the module grade"
        assert second["components"][0]["exam_title"] == "Erfundene Klausur"
        twice = client.post(base, json={"title": "Doppelt", "exam_id": exam_id})
        too_much = client.post(base, json={"title": "Zu viel", "weight": "101"})
        unknown = client.post(base, json={"title": "Fremd", "exam_id": 999})

        klausur = second["components"][0]
        url = f"/api/grades/components/{klausur['id']}"
        graded = client.patch(url, json={"expected_revision": 1, "grade": "2.0"})
        assert graded.status_code == 200, graded.text
        assert graded.json()["interim_grade"] == "1.70"
        assert graded.json()["components"][0]["weight"] == "70.00", "unsent fields stay"
        stale = client.patch(url, json={"expected_revision": 1, "grade": "1.0"})
        exams = client.get("/api/exams").json()["exams"]
        assert (exams[0]["grade"], exams[0]["grade_module_id"]) == ("2.00", item["id"])

        removed = client.post(f"{url}/archive", json={"expected_revision": 2})
        assert [part["title"] for part in removed.json()["components"]] == ["Projekt"]
        assert removed.json()["components"][0]["share"] == "100.00"
        restored = client.post(f"{url}/restore", json={"expected_revision": 3})
        assert [part["title"] for part in restored.json()["components"]] == ["Klausur", "Projekt"]

    assert (twice.status_code, too_much.status_code, unknown.status_code, stale.status_code) == (409, 422, 422, 409)
    with factory() as session:
        part = session.get(GradeComponent, klausur["id"])
        assert part is not None and part.revision == 4
        assert [entry["grade_hundredths"] for entry in part.history] == [None, 200, 200]


def test_portal_modules_accept_parts_and_a_course_but_no_edits(settings, factory, coordinator):
    _, _, course_id, _ = prepare(factory)
    with factory() as session:
        portal = AcademicModule(source="primuss", source_key="x", title="Portalmodul", ects_hundredths=500,
                                status="open", revision=1)
        session.add(portal)
        session.commit()
        portal_id = portal.id
    with client_for(settings, coordinator) as client:
        edit = client.put(f"/api/grades/{portal_id}", json={"title": "Neu", "ects": "5", "status": "open",
                                                           "expected_revision": 1})
        linked = client.post(f"/api/grades/{portal_id}/course",
                             json={"course_id": course_id, "expected_revision": 1})
        unknown = client.post(f"/api/grades/{portal_id}/course",
                              json={"course_id": 999, "expected_revision": 2})
        stale = client.post(f"/api/grades/{portal_id}/course",
                            json={"course_id": None, "expected_revision": 1})
        part = client.post(f"/api/grades/{portal_id}/components", json={"title": "Klausur"})

    assert edit.status_code == 403
    assert linked.json()["course_id"] == course_id and linked.json()["title"] == "Portalmodul"
    assert (unknown.status_code, stale.status_code, part.status_code) == (422, 409, 201)


def test_semesters_carry_their_average_newest_first(settings, factory, coordinator):
    old_id, current_id, _, _ = prepare(factory)
    with client_for(settings, coordinator) as client:
        empty = client.get("/api/grades").json()
        assert [(row["semester_name"], row["module_count"], row["is_current"]) for row in empty["semesters"]] == [
            ("Erfundenes Wintersemester", 0, True)]
        module(client, title="A", semester_id=old_id, status="passed", grade="1.0", ects="5")
        module(client, title="B", semester_id=old_id, status="passed", grade="3.0", ects="5")
        module(client, title="C", semester_id=current_id, status="passed", grade="2.0", ects="10")
        module(client, title="D", semester_id=current_id)
        module(client, title="E")
        dashboard = client.get("/api/grades").json()

    rows = dashboard["semesters"]
    assert [row["semester_name"] for row in rows] == [
        "Erfundenes Wintersemester", "Erfundenes Sommersemester", None]
    assert [(row["average"], row["graded_count"], row["module_count"]) for row in rows] == [
        ("2.00", 1, 2), ("2.00", 2, 2), (None, 0, 1)]
    assert dashboard["average"] == "2.00"
    with factory() as session:
        assert session.scalars(select(GradeComponent)).all() == []
