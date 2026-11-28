# SPDX-License-Identifier: AGPL-3.0-or-later
"""The course list and the course page, answered from one request each."""

from datetime import UTC, datetime, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.courses.api import course_router
from app.courses.matching import CourseMatcher
from app.courses.overview_repository import CourseOverviewRepository
from app.courses.overview_service import CourseOverviewService, task_state
from app.db.models import (
    Announcement,
    Assignment,
    AssignmentAttachment,
    AssignmentSubmission,
    CalendarEvent,
    Course,
    CourseGradeItem,
    Exam,
    Grade,
    ObjectMetadata,
    Resource,
    ResourceVersion,
    Semester,
)

NOW = datetime(2026, 11, 2, 9, 0, tzinfo=UTC)


def seed(factory, courses: int = 1) -> int:
    with factory() as session:
        semester = Semester(name="Winter", is_current=True)
        session.add(semester)
        session.flush()
        first = 0
        for number in range(1, courses + 1):
            course = Course(source="moodle", source_id=str(100 + number), semester_id=semester.id,
                            name="Programmieren 1 (WiSe 26/27)" if number == 1 else f"Fach Nummer {number}")
            session.add(course)
            session.flush()
            first = first or course.id
            tasks = [
                Assignment(source="moodle", source_key=f"{number}:{key}", course_id=course.id, title=key,
                           due_at=NOW + timedelta(days=offset), delivery="unknown",
                           url="https://moodle.example.invalid/mod/assign/view.php?id=1")
                for key, offset in (("handed-in", -3), ("late", -2), ("unknown", -1), ("soon", 4), ("ticked", 5))
            ]
            tasks.append(Assignment(source="moodle", source_key=f"{number}:gone", course_id=course.id,
                                    title="gone", removed_upstream=True))
            session.add_all(tasks)
            session.flush()
            session.add_all([
                AssignmentSubmission(assignment_id=tasks[0].id, status="graded", grade="1,3", checked_at=NOW),
                AssignmentSubmission(assignment_id=tasks[1].id, status="none", checked_at=NOW),
                ObjectMetadata(object_type="assignment", object_id=str(tasks[4].id), workflow_status="done"),
                CourseGradeItem(source="moodle", source_key=f"{number}:c", course_id=course.id, item_type="course",
                                grade="87,00", percentage="87 %", position=3, checked_at=NOW),
                CourseGradeItem(source="moodle", source_key=f"{number}:a", course_id=course.id, item_type="mod",
                                module="assign", assignment_id=tasks[3].id, name="soon", position=1,
                                feedback="Aus dem Notenbuch", checked_at=NOW),
                CourseGradeItem(source="moodle", source_key=f"{number}:old", course_id=course.id, item_type="mod",
                                name="weg", removed_upstream=True, checked_at=NOW),
                Announcement(source="moodle", source_key=f"{number}:post", course_id=course.id, title="Hallo",
                             body="Text", url="javascript:alert(1)", created_at=NOW, forum_name="Forum"),
            ])
            resource = Resource(source="moodle", source_key=f"{number}:file", course_id=course.id, kind="file",
                                name="Blatt.pdf", url="")
            session.add(resource)
            session.flush()
            session.add(AssignmentAttachment(assignment_id=tasks[3].id, resource_id=resource.id))
            for version in (1, 2):
                session.add(ResourceVersion(resource_id=resource.id, version=version, sha256=str(version) * 64,
                                            size=version * 10, relative_path=f"{number}-{version}.pdf",
                                            mime_type="application/pdf"))
        exam = Exam(course_id=None, source_key="exam", title="Klausur Programmieren 1",
                    exam_at=NOW + timedelta(days=60))
        passed = Exam(course_id=first, source_key="passed", title="Vorprüfung", exam_at=NOW - timedelta(days=30))
        session.add_all([exam, passed])
        session.flush()
        session.add_all([
            Grade(exam_id=passed.id, value="2,3", checked_at=NOW - timedelta(days=3)),
            Grade(exam_id=passed.id, value="2,0", checked_at=NOW - timedelta(days=1)),
            CalendarEvent(source="mycampus-plan", source_key="past", title="Programmieren 1",
                          starts_at=NOW - timedelta(days=1)),
            CalendarEvent(source="moodle", source_key="due", course_id=first, title="Abgabe fällig",
                          starts_at=NOW + timedelta(hours=1)),
            CalendarEvent(source="mycampus-plan", source_key="next", title="Programmieren 1 Vorlesung",
                          starts_at=NOW + timedelta(days=1), ends_at=NOW + timedelta(days=1, hours=2)),
            CalendarEvent(source="mycampus-plan", source_key="later", title="Programmieren 1 Übung",
                          starts_at=NOW + timedelta(days=2)),
        ])
        session.commit()
        return first


def service(factory, settings) -> CourseOverviewService:
    return CourseOverviewService(CourseOverviewRepository(factory, settings), settings, clock=lambda: NOW)


def test_course_list_names_what_is_next_and_how_far_tasks_are(settings, factory):
    course_id = seed(factory)
    result = service(factory, settings).courses(False)
    card = next(item for item in result["courses"] if item["id"] == course_id)
    assert card["progress"] == {"total": 5, "done": 2, "open": 1, "overdue": 1, "past": 1}
    assert card["next_event"]["title"] == "Programmieren 1 Vorlesung"
    assert card["next_exam"]["title"] == "Klausur Programmieren 1"
    assert result["semesters"][0]["is_current"] is True


def test_course_page_joins_states_grades_files_and_posts(settings, factory):
    course_id = seed(factory)
    page = service(factory, settings).course(course_id)
    tasks = {item["title"]: item for item in page["assignments"]}
    assert {title: item["state"] for title, item in tasks.items()} == {
        "handed-in": "done", "late": "overdue", "unknown": "past", "soon": "open", "ticked": "done",
        "gone": "removed"}
    assert tasks["handed-in"]["grade"] == "1,3"
    assert tasks["soon"]["feedback"] == "Aus dem Notenbuch"
    assert [(item["name"], item["size"]) for item in tasks["soon"]["attachments"]] == [("Blatt.pdf", 20)]
    assert page["course_grade"]["grade"] == "87,00"
    assert [item["name"] for item in page["grade_items"]] == ["soon"]
    assert [(item["title"], item["value"]) for item in page["exam_grades"]] == [("Vorprüfung", "2,0")]
    assert page["posts"][0]["url"] is None
    assert page["moodle_url"] == "https://moodle.example.invalid/course/view.php?id=101"
    assert page["moodle_grades_url"] == "https://moodle.example.invalid/grade/report/user/index.php?id=101"


def test_number_of_queries_does_not_grow_with_the_number_of_courses(settings, factory):
    def queries(count: int) -> int:
        statements: list[str] = []
        bind = factory.kw["bind"]

        def record(_conn, _cursor, statement, *_args):
            statements.append(statement)

        event.listen(bind, "before_cursor_execute", record)
        try:
            assert len(service(factory, settings).courses(True)["courses"]) >= count
        finally:
            event.remove(bind, "before_cursor_execute", record)
        return len(statements)

    seed(factory, 1)
    one = queries(1)
    with factory() as session:
        for number in range(2, 8):
            course = Course(source="moodle", source_id=str(500 + number), name=f"Weiteres Fach {number}")
            session.add(course)
            session.flush()
            session.add(Assignment(source="moodle", source_key=f"extra:{number}", course_id=course.id, title="x"))
        session.commit()
    assert queries(7) == one


def test_routes_answer_and_refuse_document_collections(settings, factory, coordinator):
    course_id = seed(factory)
    with factory() as session:
        documents = Course(source="mycampus", source_id="docs", name="Unterlagen Studiengang")
        session.add(documents)
        session.commit()
        documents_id = documents.id
    app = FastAPI()
    app.include_router(course_router(settings, factory, coordinator))
    client = TestClient(app)
    listed = client.get("/api/course-overview").json()
    assert [item["id"] for item in listed["courses"]] == [course_id]
    assert client.get(f"/api/courses/{course_id}/summary").status_code == 200
    assert client.get(f"/api/courses/{documents_id}/summary").status_code == 404
    assert client.get("/api/courses/9999/summary").status_code == 404


def test_extension_and_in_person_work_are_never_called_overdue():
    late = Assignment(due_at=NOW - timedelta(days=1), delivery="unknown", removed_upstream=False)
    none = AssignmentSubmission(status="none", extension_at=NOW + timedelta(days=1))
    assert task_state(late, none, None, NOW) == "open"
    late.delivery = "in_person"
    assert task_state(late, AssignmentSubmission(status="none"), None, NOW) == "past"


def test_matching_leaves_ambiguous_and_numbered_titles_alone():
    def course(identifier, name, semester=1, active=True):
        return Course(id=identifier, name=name, semester_id=semester, is_active=active)

    matcher = CourseMatcher([course(1, "Mathematik"), course(2, "Mathematik 2"),
                             course(3, "Englisch", semester=1), course(4, "Englisch", semester=2),
                             course(5, "Physik"), course(6, "Physik")], {2})
    assert matcher.match("Mathematik Vorlesung") == 1
    assert matcher.match("Mathematik 2 Übung") == 2
    assert matcher.match("Mathematik 3") is None
    assert matcher.match("Englisch B2") == 4
    assert matcher.match("Physik") is None
    assert matcher.match("Mathematikum") is None
