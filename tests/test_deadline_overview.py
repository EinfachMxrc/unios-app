# SPDX-License-Identifier: AGPL-3.0-or-later

"""The grouped deadline list and what counts as finished."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.db.models import Assignment, Course, Deadline, ObjectMetadata, utc_now
from app.deadlines.repository import DeadlineOverviewRepository
from app.deadlines.service import DeadlineOverviewService, group_of
from app.main import create_app
from app.submissions.service import SubmissionCheck, save_check

# Wednesday, 25 November 2026, 12:00 in campus time.
NOW = datetime(2026, 11, 25, 11, 0, tzinfo=UTC)


def course(session, key: str = "1", active: bool = True) -> int:
    item = Course(source="fixture", source_id=key, name=f"Kurs {key}", is_active=active)
    session.add(item)
    session.flush()
    return item.id


def assignment(session, course_id: int, key: str, **values) -> Assignment:
    item = Assignment(source="fixture", source_key=key, course_id=course_id, title=key, **values)
    session.add(item)
    session.flush()
    return item


def deadline(session, key: str, due_at: datetime, **values) -> Deadline:
    item = Deadline(source="fixture", source_key=key, title=key, due_at=due_at, **values)
    session.add(item)
    session.flush()
    return item


def titles(overview) -> dict[str, list[str]]:
    return {group.id: [item.title for item in group.items] for group in overview.groups if group.items}


def test_groups_follow_campus_days_and_weeks(settings):
    zone = settings.timezone

    def group(day: int, hour: int, month: int = 11) -> str:
        due = datetime(2026, month, day, hour, tzinfo=zone)
        return group_of("not_started", due, NOW, zone)

    assert group(24, 23) == "overdue"
    assert group(25, 11) == "overdue"
    assert group(25, 23) == "today"
    assert group(26, 0) == "this_week"
    assert group(29, 23) == "this_week"
    assert group(30, 0) == "next_week"
    assert group(6, 23, month=12) == "next_week"
    assert group(7, 0, month=12) == "later"
    assert group_of("not_started", None, NOW, zone) == "no_date"
    assert group_of("submitted", NOW - timedelta(days=3), NOW, zone) == "done"


def test_the_list_collects_dated_undated_and_finished_work(settings, factory):
    with factory() as session:
        current = course(session)
        former = course(session, "2", active=False)
        handed_in = assignment(session, current, "Abgegeben", due_at=NOW - timedelta(days=2))
        deadline(session, "Abgegeben", NOW - timedelta(days=2), course_id=current, assignment_id=handed_in.id)
        open_work = assignment(session, current, "Offen", due_at=NOW + timedelta(days=1))
        deadline(session, "Offen", NOW + timedelta(days=1), course_id=current, assignment_id=open_work.id)
        deadline(session, "Rückmeldung", NOW - timedelta(days=9))
        deadline(session, "Alt überfällig", NOW - timedelta(days=30))
        finished = deadline(session, "Erledigt", NOW - timedelta(days=1))
        session.add(ObjectMetadata(object_type="deadline", object_id=str(finished.id), workflow_status="done"))
        deadline(session, "Zurückgezogen", NOW + timedelta(days=2), removed_upstream=True)
        withdrawn = assignment(session, current, "Frist zurückgezogen", due_at=NOW + timedelta(days=2))
        deadline(session, "Frist zurückgezogen", NOW + timedelta(days=2), assignment_id=withdrawn.id,
                 removed_upstream=True)
        assignment(session, current, "Ohne Termin", due_note="Abgabe nach der Übung")
        assignment(session, former, "Altes Semester ohne Termin")
        assignment(session, current, "Entfernt", removed_upstream=True)
        assignment(session, current, "Nur an der Aufgabe", due_at=NOW + timedelta(days=40))
        session.commit()
        handed_in_id = handed_in.id
    save_check(settings, SubmissionCheck(assignment_id=handed_in_id, checked_at=utc_now(), status="submitted"))
    service = DeadlineOverviewService(DeadlineOverviewRepository(factory), settings, clock=lambda: NOW)
    overview = service.overview()
    assert [group.id for group in overview.groups] == [
        "overdue", "today", "this_week", "next_week", "later", "no_date", "done"]
    assert titles(overview) == {
        "overdue": ["Rückmeldung", "Alt überfällig"],
        "this_week": ["Offen"],
        "later": ["Nur an der Aufgabe"],
        "no_date": ["Ohne Termin"],
        "done": ["Erledigt", "Abgegeben"],
    }
    items = {item.title: item for group in overview.groups for item in group.items}
    assert (items["Abgegeben"].status, items["Abgegeben"].origin) == ("submitted", "moodle")
    assert items["Erledigt"].status == "done"
    assert items["Ohne Termin"].needs_confirmation
    assert items["Ohne Termin"].deadline_id is None
    assert items["Offen"].course_name == "Kurs 1"
    assert service.finished_deadline_ids() == {items["Erledigt"].deadline_id, items["Abgegeben"].deadline_id}


def test_finished_work_leaves_the_home_page_and_overdue_views(settings, factory, coordinator):
    soon = utc_now() + timedelta(days=2)
    with factory() as session:
        current = course(session)
        item = assignment(session, current, "Blatt", due_at=soon)
        deadline(session, "Blatt", soon, course_id=current, assignment_id=item.id)
        late = assignment(session, current, "Spät", due_at=utc_now() - timedelta(days=2))
        deadline(session, "Spät", utc_now() - timedelta(days=2), course_id=current, assignment_id=late.id)
        session.commit()
        ids = (item.id, late.id)
    with TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)) as client:
        assert [row["title"] for row in client.get("/api/overview").json()["deadlines"]] == ["Blatt"]
        for identifier in ids:
            saved = client.put(f"/api/assignments/{identifier}/progress",
                               json={"status": "submitted", "expected_revision": 0})
            assert saved.status_code == 200, saved.text
        assert client.get("/api/overview").json()["deadlines"] == []
        groups = {group["id"]: group for group in client.get("/api/deadlines/overview").json()["groups"]}
        assert groups["done"]["total"] == 2
        assert groups["overdue"]["total"] == 0
        for params in ({"time_filter": "overdue"}, {"submission_filter": "unsubmitted"}):
            preview = client.get("/api/collections/preview", params={"kind": "deadlines", **params})
            assert preview.json()["total"] == 0, preview.text
