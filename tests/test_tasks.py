# SPDX-License-Identifier: AGPL-3.0-or-later

"""Personal tasks: repeatable creation, revision-safe edits, trash and export."""

from uuid import uuid4

from fastapi.testclient import TestClient

from app.db.models import Course
from app.export.repository import TABLES
from app.main import create_app


def prepare(factory) -> int:
    with factory() as session:
        course = Course(source="moodle", source_id="1", name="Mathematik")
        session.add(course)
        session.commit()
        return course.id


def client_for(settings, factory, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def test_creating_a_task_twice_stores_it_once(settings, factory, coordinator):
    course_id = prepare(factory)
    payload = {"id": str(uuid4()), "title": "  Skript   lesen ", "due_on": "2026-11-27", "course_id": course_id}
    with client_for(settings, factory, coordinator) as client:
        first = client.post("/api/tasks", json=payload)
        assert first.status_code == 201, first.text
        assert first.json()["title"] == "Skript lesen"
        assert first.json()["course_name"] == "Mathematik"
        assert client.post("/api/tasks", json=payload).json()["id"] == payload["id"]
        assert len(client.get("/api/tasks").json()["tasks"]) == 1
        assert client.post("/api/tasks", json={**payload, "title": "Etwas anderes"}).status_code == 409


def test_blank_titles_and_unknown_courses_are_rejected(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        assert client.post("/api/tasks", json={"id": str(uuid4()), "title": "   "}).status_code == 400
        assert client.post("/api/tasks", json={"id": str(uuid4()), "title": "x", "course_id": 999}).status_code == 400
        assert client.get("/api/tasks").json()["tasks"] == []


def test_edits_need_the_current_revision_and_track_completion(settings, factory, coordinator):
    prepare(factory)
    task_id = str(uuid4())
    with client_for(settings, factory, coordinator) as client:
        client.post("/api/tasks", json={"id": task_id, "title": "Blatt 4", "due_on": "2026-11-27"})
        done = client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 1, "status": "done"})
        assert done.status_code == 200, done.text
        assert done.json()["completed_at"]
        assert done.json()["due_on"] == "2026-11-27"
        stale = client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 1, "title": "Zu spät"})
        assert stale.status_code == 409
        reopened = client.patch(f"/api/tasks/{task_id}",
                                json={"expected_revision": 2, "status": "open", "due_on": None})
        assert reopened.json()["completed_at"] is None
        assert reopened.json()["due_on"] is None
        empty = client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 3, "title": None})
        assert empty.status_code == 400


def test_unfinished_tasks_come_first_ordered_by_due_date(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        ids = {}
        for title, due in (("Ohne Datum", None), ("Später", "2026-12-01"), ("Bald", "2026-11-26"),
                           ("Fertig", "2026-11-01")):
            ids[title] = str(uuid4())
            client.post("/api/tasks", json={"id": ids[title], "title": title, "due_on": due})
        client.patch(f"/api/tasks/{ids['Fertig']}", json={"expected_revision": 1, "status": "done"})
        titles = [item["title"] for item in client.get("/api/tasks").json()["tasks"]]
        assert titles == ["Bald", "Später", "Ohne Datum", "Fertig"]


def test_a_trashed_task_is_hidden_and_can_come_back(settings, factory, coordinator):
    prepare(factory)
    task_id = str(uuid4())
    with client_for(settings, factory, coordinator) as client:
        client.post("/api/tasks", json={"id": task_id, "title": "Anmelden"})
        assert client.post(f"/api/tasks/{task_id}/trash").status_code == 200
        assert client.get("/api/tasks").json()["tasks"] == []
        assert client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 2, "status": "done"}).status_code == 404
        listed = client.get("/api/trash").json()["items"]
        assert [(item["kind"], item["title"]) for item in listed] == [("task", "Anmelden")]
        assert client.post(f"/api/trash/task/{task_id}/restore").status_code == 200
        assert [item["title"] for item in client.get("/api/tasks").json()["tasks"]] == ["Anmelden"]
        client.post(f"/api/tasks/{task_id}/trash")
        assert client.delete("/api/trash").json() == {"erased": 1}
        assert client.get("/api/trash").json()["items"] == []


def test_one_task_can_be_read_until_it_is_in_the_trash(settings, factory, coordinator):
    prepare(factory)
    task_id = str(uuid4())
    with client_for(settings, factory, coordinator) as client:
        client.post("/api/tasks", json={"id": task_id, "title": "Blatt 5", "notes": "Seite 3"})
        assert client.get(f"/api/tasks/{task_id}").json()["notes"] == "Seite 3"
        assert client.get(f"/api/tasks/{uuid4()}").status_code == 404
        assert client.post(f"/api/tasks/{task_id}/trash").status_code == 200
        assert client.get(f"/api/tasks/{task_id}").status_code == 404


def test_tasks_belong_to_the_personal_export():
    assert TABLES["tasks"] == "tasks"


def add(client, title, **fields) -> str:
    task_id = str(uuid4())
    created = client.post("/api/tasks", json={"id": task_id, "title": title, **fields})
    assert created.status_code == 201, created.text
    return task_id


def listed(client) -> dict[str, dict]:
    return {item["title"]: item for item in client.get("/api/tasks").json()["tasks"]}


def test_subtasks_report_progress_and_stay_one_level_deep(settings, factory, coordinator):
    course_id = prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        parent = add(client, "Hausarbeit", course_id=course_id)
        first = add(client, "Gliederung", parent_id=parent)
        add(client, "Quellen", parent_id=parent)
        client.patch(f"/api/tasks/{first}", json={"expected_revision": 1, "status": "done"})
        tasks = listed(client)
        assert (tasks["Hausarbeit"]["subtask_done"], tasks["Hausarbeit"]["subtask_total"]) == (1, 2)
        assert tasks["Gliederung"]["parent_id"] == parent
        # A subtask belongs to the same course as the task it is part of.
        assert tasks["Gliederung"]["course_id"] == course_id
        for wrong in (first, str(uuid4())):
            refused = client.post("/api/tasks", json={"id": str(uuid4()), "title": "x", "parent_id": wrong})
            assert refused.status_code == 400, refused.text


def test_finished_subtasks_stay_with_their_parent_beyond_the_done_limit(settings, factory, coordinator, monkeypatch):
    prepare(factory)
    monkeypatch.setattr("app.tasks.service.DONE_LIMIT", 1)
    with client_for(settings, factory, coordinator) as client:
        parent = add(client, "Projekt")
        for title in ("Eins", "Zwei"):
            child = add(client, title, parent_id=parent)
            client.patch(f"/api/tasks/{child}", json={"expected_revision": 1, "status": "done"})
        for title in ("Alt", "Neu"):
            done = add(client, title)
            client.patch(f"/api/tasks/{done}", json={"expected_revision": 1, "status": "done"})
        assert set(listed(client)) == {"Projekt", "Eins", "Zwei", "Neu"}


def test_labels_are_tidied_and_can_be_changed(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        task_id = add(client, "Lesen", labels=["  #Klausur ", "klausur", "Woche   1", ""])
        assert listed(client)["Lesen"]["labels"] == ["Klausur", "Woche 1"]
        changed = client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 1, "labels": []})
        assert changed.json()["labels"] == []
        too_long = client.patch(f"/api/tasks/{task_id}", json={"expected_revision": 2, "labels": ["x" * 41]})
        assert too_long.status_code == 400
        too_many = client.patch(f"/api/tasks/{task_id}",
                                json={"expected_revision": 2, "labels": [str(n) for n in range(11)]})
        assert too_many.status_code == 400


def test_moving_a_task_changes_status_and_order_without_touching_other_revisions(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        ids = {title: add(client, title) for title in ("A", "B", "C")}
        moved = client.post(f"/api/tasks/{ids['C']}/move",
                            json={"expected_revision": 1, "before_id": ids["A"], "status": "doing"})
        assert moved.status_code == 200, moved.text
        assert (moved.json()["status"], moved.json()["revision"]) == ("doing", 2)
        tasks = listed(client)
        assert sorted(tasks, key=lambda title: tasks[title]["position"]) == ["C", "A", "B"]
        assert tasks["A"]["revision"] == 1
        to_end = client.post(f"/api/tasks/{ids['C']}/move",
                             json={"expected_revision": 2, "before_id": None, "status": "done"})
        assert to_end.json()["completed_at"]
        tasks = listed(client)
        assert sorted(tasks, key=lambda title: tasks[title]["position"]) == ["A", "B", "C"]
        stale = client.post(f"/api/tasks/{ids['C']}/move", json={"expected_revision": 1, "before_id": None})
        assert stale.status_code == 409
        child = add(client, "Kind", parent_id=ids["A"])
        for before in (child, ids["B"]):
            wrong = client.post(f"/api/tasks/{ids['B']}/move", json={"expected_revision": 1, "before_id": before})
            assert wrong.status_code == 400
        assert client.post(f"/api/tasks/{uuid4()}/move",
                           json={"expected_revision": 1, "before_id": None}).status_code == 404


def test_trashing_a_task_takes_its_subtasks_along_and_brings_them_back(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        parent = add(client, "Umzug")
        add(client, "Kisten", parent_id=parent)
        gone = add(client, "Früher gelöscht", parent_id=parent)
        client.post(f"/api/tasks/{gone}/trash")
        client.post(f"/api/tasks/{parent}/trash")
        assert listed(client) == {}
        trash = [item["title"] for item in client.get("/api/trash").json()["items"]]
        assert sorted(trash) == ["Früher gelöscht", "Umzug"]
        assert client.post(f"/api/trash/task/{parent}/restore").status_code == 200
        assert sorted(listed(client)) == ["Kisten", "Umzug"]
        client.post(f"/api/tasks/{parent}/trash")
        assert client.delete(f"/api/trash/task/{parent}").status_code in (200, 204)
        assert [item["title"] for item in client.get("/api/trash").json()["items"]] == ["Früher gelöscht"]
        client.post(f"/api/trash/task/{gone}/restore")
        assert listed(client)["Früher gelöscht"]["parent_id"] is None


def test_a_subtask_restored_without_its_parent_stands_on_its_own(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        parent = add(client, "Referat")
        child = add(client, "Folien", parent_id=parent)
        client.post(f"/api/tasks/{child}/trash")
        client.post(f"/api/tasks/{parent}/trash")
        client.post(f"/api/trash/task/{child}/restore")
        assert listed(client)["Folien"]["parent_id"] is None
        assert client.delete("/api/trash").json() == {"erased": 1}


def test_emptying_the_trash_erases_a_parent_with_its_subtasks(settings, factory, coordinator):
    prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        parent = add(client, "Alles")
        add(client, "Teil", parent_id=parent)
        client.post(f"/api/tasks/{parent}/trash")
        assert client.delete("/api/trash").json() == {"erased": 1}
        assert client.get("/api/trash").json()["items"] == []


def test_task_views_are_saved_as_collections_and_filter_tasks(settings, factory, coordinator):
    course_id = prepare(factory)
    with client_for(settings, factory, coordinator) as client:
        add(client, "Blatt rechnen", due_on="2020-01-01", course_id=course_id, labels=["Klausur"])
        add(client, "Zusammenfassung", labels=["klausur"])
        finished = add(client, "Erledigt", due_on="2020-01-01", labels=["Klausur"])
        client.patch(f"/api/tasks/{finished}", json={"expected_revision": 1, "status": "done"})
        parent = add(client, "Projekt")
        add(client, "Teilschritt", parent_id=parent, due_on="2020-01-02")
        config = {"kind": "tasks", "view": "board", "tag": "Klausur"}
        saved = client.post("/api/collections", json={"name": "Klausurvorbereitung", "config": config})
        assert saved.status_code == 200, saved.text
        assert saved.json()["config"]["task_due"] == "all"
        results = client.get(f"/api/collections/{saved.json()['id']}/results").json()
        assert sorted(item["title"] for item in results["items"]) == [
            "Blatt rechnen", "Erledigt", "Zusammenfassung"]
        assert {item["kind"] for item in results["items"]} == {"tasks"}
        assert results["items"][0]["url"].startswith("/deadlines?task=")

        def titles(**params):
            response = client.get("/api/collections/preview", params={"kind": "tasks", **params})
            assert response.status_code == 200, response.text
            return sorted(item["title"] for item in response.json()["items"])

        assert titles(task_due="overdue") == ["Blatt rechnen", "Teilschritt"]
        assert titles(task_due="undated") == ["Projekt", "Zusammenfassung"]
        assert titles(query="blatt") == ["Blatt rechnen"]
        assert titles(course_id=course_id) == ["Blatt rechnen"]
        assert titles(workflow_status="done") == ["Erledigt"]
        mixed = client.get("/api/collections/preview", params={"kind": "all"}).json()["items"]
        assert "tasks" not in {item["kind"] for item in mixed}
        refused = client.get("/api/collections/preview", params={"kind": "notes", "task_due": "overdue"})
        assert refused.status_code == 422
        assert client.get("/api/collections/preview",
                          params={"kind": "tasks", "priority": "high"}).status_code == 422
