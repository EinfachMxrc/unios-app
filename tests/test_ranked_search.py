# SPDX-License-Identifier: AGPL-3.0-or-later

"""One ranked list over every kind of entry: order, filters, trash and time budget.

All content is invented. The database is built by the real migrations, so the
full-text tables and triggers are the ones the app ships.
"""

import json
import time
from datetime import UTC, date, datetime, timedelta
from functools import partial
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import insert, text

from alembic import command
from app.db.models import (
    AnkiCardQueue,
    Announcement,
    AssessmentTask,
    Assignment,
    CalendarEvent,
    CodingTask,
    Course,
    CourseScratchpad,
    Deadline,
    Exam,
    Exercise,
    InboxClip,
    Jot,
    LearningTopic,
    MailItem,
    MaterialAnnotation,
    Note,
    ObjectMetadata,
    Project,
    Resource,
    ResourceText,
    ResourceVersion,
    Semester,
    Task,
)
from app.db.session import make_engine, make_session_factory
from app.main import create_app
from app.search.ranked_repository import (
    BudgetExceeded,
    Filters,
    RankedSearchRepository,
    Terms,
)
from app.search.ranked_service import RankedRequest, RankedSearchService

NOW = datetime.now(UTC)
# A complete search over 16,000 pages. Generous for a loaded CI machine; the app's budget is 0.6 seconds.
ANSWER_WITHIN_SECONDS = 1.5


@pytest.fixture
def database(settings, coordinator):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    try:
        yield make_session_factory(engine)
    finally:
        engine.dispose()


@pytest.fixture
def service(database, settings):
    return RankedSearchService(RankedSearchRepository(database, settings), budget=30)


def add_course(session, name="Programmieren 1", source_id="p1", **values) -> int:
    course = Course(source="moodle", source_id=source_id, name=name, **values)
    session.add(course)
    session.flush()
    return course.id


def add_note(session, course_id, title, body, updated=None, deleted=False) -> str:
    identifier = str(uuid4())
    session.add(Note(id=identifier, course_id=course_id, title=title, current_revision=1,
                     updated_at=updated or NOW, deleted_at=NOW if deleted else None))
    session.flush()
    if not deleted:
        session.execute(text("INSERT INTO notes_fts(note_id,title,body) VALUES (:id,:title,:body)"),
                        {"id": identifier, "title": title, "body": body})
    return identifier


def add_document(session, course_id, name, pages=(), **values) -> tuple[int, int]:
    resource = Resource(source="fixture", source_key=str(uuid4()), course_id=course_id, kind="file", name=name,
                        url="https://example.invalid/file.pdf", **values)
    session.add(resource)
    session.flush()
    version = ResourceVersion(resource_id=resource.id, version=1, sha256="a" * 64, relative_path="uni/file.pdf",
                              size=10, mime_type="application/pdf")
    session.add(version)
    session.flush()
    for number, body in enumerate(pages, 1):
        session.add(ResourceText(version_id=version.id, page_number=number, text=body))
    session.flush()
    return resource.id, version.id


def titles(result) -> list[str]:
    return [hit.title for hit in result.hits]


def seed_every_kind(session) -> int:
    semester = Semester(name="Wintersemester")
    session.add(semester)
    session.flush()
    course = add_course(session, "Rekursion und Algorithmen", semester_id=semester.id)
    resource, version = add_document(session, course, "Rekursion Folien.pdf", ["Basisfall", "Rekursion im Baum"])
    add_note(session, course, "Rekursion Mitschrift", "Der Basisfall zuerst.")
    session.add(CourseScratchpad(course_id=course, body="Sprechstunde zur Rekursion"))
    jot = str(uuid4())
    session.add(Jot(id=jot, kind="thought", body="Rekursion wiederholen"))
    session.flush()
    session.execute(text("INSERT INTO jots_fts(jot_id,body) VALUES (:id,'Rekursion wiederholen')"), {"id": jot})
    session.add(MaterialAnnotation(id=str(uuid4()), resource_id=resource, source_version_id=version,
                                   kind="question", quote="Basisfall", comment="Wann endet die Rekursion?",
                                   source_page=1))
    clip = str(uuid4())
    session.add(InboxClip(id=clip, kind="text", title="Artikel Rekursion", body="Gesammelt", filed=True))
    session.flush()
    session.execute(text("INSERT INTO inbox_clips_fts(clip_id,title,body) VALUES (:id,'Artikel Rekursion','x')"),
                    {"id": clip})
    session.add(Task(id=str(uuid4()), title="Rekursion üben", due_on=date.today() + timedelta(days=2)))
    assignment = Assignment(source="moodle", source_key="a", course_id=course, title="Blatt Rekursion",
                            due_at=NOW + timedelta(days=3))
    session.add(assignment)
    session.flush()
    session.add_all([
        Deadline(source="moodle", source_key="from-assignment", course_id=course, assignment_id=assignment.id,
                 title="Blatt Rekursion", due_at=NOW + timedelta(days=3)),
        Deadline(source="manual", source_key="own", course_id=course, title="Anmeldung Rekursion-Praktikum",
                 due_at=NOW + timedelta(days=9)),
        Exam(course_id=course, source_key="exam", title="Klausur Rekursion", exam_at=NOW + timedelta(days=40)),
        AnkiCardQueue(resource_id=resource, status="approved", origin="manual", payload=json.dumps(
            {"card_type": "basic", "front": "Was ist Rekursion?", "back": "Selbstaufruf",
             "course": "Rekursion und Algorithmen", "topic": "Grundlagen"})),
        Announcement(source="moodle", source_key="n", course_id=course, title="Tutorium",
                     body="Thema Rekursion am Montag", url="https://example.org/forum/1"),
        Project(name="Rekursion Visualizer", course_id=course),
        CodingTask(course_id=course, title="Rekursion implementieren", template="t", template_version="1",
                   language="python", difficulty="easy", learning_goal="Basisfall"),
        AssessmentTask(course_id=course, title="Quiz Rekursion", type="multiple_choice", level=1, payload={},
                       status="active"),
        MailItem(source_hash="m", sender="dozent@example.invalid", subject="Rekursion Nachfrage"),
    ])
    topic = LearningTopic(course_id=course, slug="rek", name="Rekursion")
    session.add(topic)
    session.flush()
    session.add(Exercise(topic_id=topic.id, question="Erkläre Rekursion an einem Beispiel.", solution="..."))
    for week in (-7, 1, 8):
        session.add(CalendarEvent(source="manual", source_key=f"lecture-{week}", course_id=course,
                                  title="Vorlesung Rekursion", starts_at=NOW + timedelta(days=week)))
    session.commit()
    return course


def test_every_kind_of_entry_appears_in_one_list(database, service):
    with database() as session:
        seed_every_kind(session)
    result = service.search(RankedRequest("rekursion"))
    kinds = [hit.kind for hit in result.hits]
    assert sorted(kinds) == sorted([
        "course", "note", "course_note", "jot", "document", "annotation", "clip", "task", "assignment",
        "event", "deadline", "exam", "card", "announcement", "project", "exercise", "coding_task",
        "assessment_task", "mail"])
    assert not result.partial and not result.capped
    assert result.counts == {"notes": 3, "material": 3, "tasks": 2, "dates": 3, "cards": 1, "courses": 1,
                             "other": 6}
    by_kind = {hit.kind: hit for hit in result.hits}
    assert by_kind["task"].href == f"/deadlines?task={by_kind['task'].key}#tasks"
    assert by_kind["assignment"].href.endswith(f"#assignment-{by_kind['assignment'].key}")
    assert by_kind["card"].href == f"/study/cards#card-{by_kind['card'].key}"
    assert by_kind["announcement"].external and by_kind["announcement"].href == "https://example.org/forum/1"
    # The deadline created by an assignment is found as that assignment only.
    assert by_kind["deadline"].title == "Anmeldung Rekursion-Praktikum"
    # A weekly lecture is one hit, on its next date.
    assert by_kind["event"].when is not None and NOW < by_kind["event"].when < NOW + timedelta(days=2)
    # The document opens on the page that matched.
    assert by_kind["document"].page == 2 and by_kind["document"].href.endswith("?page=2")
    assert "Rekursion" in (by_kind["document"].excerpt or "")


def test_title_matches_rank_above_text_matches(database, service):
    with database() as session:
        course = add_course(session)
        old = NOW - timedelta(days=500)
        add_note(session, course, "Wochenplan", "Hier steht Graphen nur im Text.")
        add_note(session, course, "Einführung in Graphen", "leer", old)
        add_note(session, course, "Graphen und Bäume", "leer", old)
        add_note(session, course, "Graphen", "leer", old)
        add_note(session, course, "Hypergraphentheorie", "leer", old)
        session.commit()
    assert titles(service.search(RankedRequest("graphen"))) == [
        "Graphen", "Graphen und Bäume", "Einführung in Graphen", "Hypergraphentheorie", "Wochenplan"]


def test_open_work_ranks_above_finished_work(database, service):
    with database() as session:
        add_course(session)
        session.add_all([
            Task(id=str(uuid4()), title="Protokoll schreiben", status="done"),
            Task(id=str(uuid4()), title="Protokoll abgeben", due_on=date.today() + timedelta(days=1)),
        ])
        session.commit()
    result = service.search(RankedRequest("protokoll"))
    assert titles(result) == ["Protokoll abgeben", "Protokoll schreiben"]
    assert [hit.done for hit in result.hits] == [False, True]


@pytest.mark.parametrize("typed", ["Übungsblatt", "uebungsblatt", "ubungsblatt", "ÜBUNG", "blatt 4", "4 uebu"])
def test_umlauts_and_word_beginnings_find_a_title(database, service, typed):
    with database() as session:
        add_document(session, add_course(session), "Übungsblatt 4.pdf")
        session.commit()
    assert titles(service.search(RankedRequest(typed))) == ["Übungsblatt 4.pdf"]


def test_every_typed_word_has_to_occur_in_a_title(database, service):
    with database() as session:
        add_document(session, add_course(session), "Übungsblatt 4.pdf")
        session.commit()
    assert service.search(RankedRequest("blatt neun")).hits == []


def test_every_typed_word_may_be_unfinished_in_full_text(database, service):
    with database() as session:
        add_note(session, add_course(session), "Mitschrift", "Die Rekursionstiefe begrenzt Funktionsaufrufe.")
        session.commit()
    assert titles(service.search(RankedRequest("rekursionst funktionsauf"))) == ["Mitschrift"]


def test_filters_apply_before_the_row_limit(database, service):
    with database() as session:
        wanted = add_course(session, "Mathematik", "m")
        other = add_course(session, "Physik", "p")
        old = add_note(session, wanted, "Matrix alt", "x", NOW - timedelta(days=400))
        for index in range(70):
            add_note(session, other, f"Matrix {index}", "x")
        session.add(ObjectMetadata(object_type="note", object_id=old, tags=["klausur"]))
        session.commit()
    assert titles(service.search(RankedRequest("matrix", filters=Filters(course_id=wanted)))) == ["Matrix alt"]
    assert titles(service.search(RankedRequest("matrix", filters=Filters(labels=("Klausur",))))) == ["Matrix alt"]
    before = Filters(before=date.today() - timedelta(days=100))
    assert titles(service.search(RankedRequest("matrix", filters=before))) == ["Matrix alt"]
    assert titles(service.search(RankedRequest("matrix", filters=Filters(labels=("unbekannt",))))) == []


def test_a_filter_alone_browses_and_an_empty_search_stays_empty(database, service):
    with database() as session:
        wanted = add_course(session, "Mathematik", "m")
        other = add_course(session, "Physik", "p")
        add_note(session, wanted, "Analysis", "x")
        add_note(session, other, "Mechanik", "x")
        session.commit()
    assert sorted(titles(service.search(RankedRequest(filters=Filters(course_id=wanted))))) == [
        "Analysis", "Mathematik"]
    assert service.search(RankedRequest("")).hits == []
    assert service.search(RankedRequest("??", filters=Filters(course_id=wanted))).hits == []


def test_open_questions_filter_keeps_questions_and_their_documents(database, service):
    with database() as session:
        course = add_course(session)
        asked, version = add_document(session, course, "Skript A.pdf", ["Heap"])
        add_document(session, course, "Skript B.pdf", ["Heap"])
        session.add(MaterialAnnotation(id=str(uuid4()), resource_id=asked, source_version_id=version,
                                       kind="question", quote="Heap", comment="Warum?", source_page=1))
        session.commit()
    result = service.search(RankedRequest("heap", filters=Filters(questions=True)))
    assert sorted(hit.kind for hit in result.hits) == ["annotation", "document"]
    assert {hit.title for hit in result.hits} == {"Skript A.pdf"}


def test_trashed_entries_stay_hidden(database, service):
    with database() as session:
        course = add_course(session)
        add_note(session, course, "Papierkorb Notiz", "x", deleted=True)
        session.add(Task(id=str(uuid4()), title="Papierkorb Aufgabe", deleted_at=NOW))
        session.add(Jot(id=str(uuid4()), kind="thought", body="Papierkorb Gedanke", deleted_at=NOW))
        session.commit()
    assert service.search(RankedRequest("papierkorb")).hits == []


def test_type_groups_exclusions_and_title_only_search(database, service):
    with database() as session:
        seed_every_kind(session)
    tasks = service.search(RankedRequest("rekursion", group="tasks"))
    assert sorted(hit.kind for hit in tasks.hits) == ["assignment", "task"]
    # Counts describe every group, so the type tabs stay informative.
    assert tasks.counts["notes"] == 3
    without = service.search(RankedRequest("rekursion", exclude=frozenset({"mail", "project"})))
    assert not {"mail", "project"} & {hit.kind for hit in without.hits}
    quick = service.search(RankedRequest("rekursion", titles_only=True))
    found = {hit.kind for hit in quick.hits}
    assert {"course", "note", "document", "task", "event", "card"} <= found
    assert not {"annotation", "course_note", "announcement"} & found
    assert next(hit for hit in quick.hits if hit.kind == "document").page == 1


def test_api_returns_the_ranked_list_and_validates_input(database, settings, coordinator, monkeypatch):
    # The time budget has its own tests; a busy test machine must not shorten this answer.
    monkeypatch.setattr("app.main.RankedSearchService", partial(RankedSearchService, budget=30))
    with database() as session:
        course = seed_every_kind(session)
    app = create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator)
    with TestClient(app) as client:
        response = client.get("/api/search/ranked", params={"q": "rekursion", "course_id": course, "limit": 3})
        assert response.status_code == 200, response.text
        body = response.json()
        assert len(body["hits"]) == 3 and body["partial"] is False
        assert body["hits"][0]["id"].startswith(f"{body['hits'][0]['kind']}:")
        assert client.get("/api/search/ranked").json()["hits"] == []
        grouped = client.get("/api/search/ranked?q=rekursion&group=dates&exclude=exam").json()
        assert sorted(hit["kind"] for hit in grouped["hits"]) == ["deadline", "event"]
        assert client.get("/api/search/ranked?q=x&group=secret").status_code == 422
        assert client.get("/api/search/ranked", params={"q": "x" * 401}).status_code == 422
        assert client.get("/api/search/ranked?q=x&limit=1000").status_code == 422


def test_a_large_workspace_answers_within_the_time_budget(database, settings):
    words = ["Analysis", "Datenbank", "Netzwerk", "Rekursion", "Matrix", "Protokoll", "Statistik", "Compiler"]
    sentence = " ".join(f"{word} Beispiel Erklärung Aufgabe" for word in words) + " "
    with database() as session:
        courses = [add_course(session, f"Kurs {index}", f"k{index}") for index in range(30)]
        session.execute(insert(Resource), [
            {"id": index, "source": "fixture", "source_key": str(index), "course_id": courses[index % 30],
             "kind": "file", "name": f"{words[index % 8]} Folien {index}.pdf", "url": ""}
            for index in range(1, 2001)])
        session.execute(insert(ResourceVersion), [
            {"id": index, "resource_id": index, "version": 1, "sha256": "a" * 64, "relative_path": "x", "size": 1,
             "mime_type": "application/pdf"} for index in range(1, 2001)])
        session.execute(insert(ResourceText), [
            {"version_id": index, "page_number": page, "text": sentence * 12}
            for index in range(1, 2001) for page in range(1, 9)])
        notes = [str(uuid4()) for _ in range(1500)]
        session.execute(insert(Note), [
            {"id": note, "course_id": courses[index % 30], "title": f"{words[index % 8]} Mitschrift {index}",
             "current_revision": 1} for index, note in enumerate(notes)])
        session.execute(text("INSERT INTO notes_fts(note_id,title,body) VALUES (:id,:title,:body)"),
                        [{"id": note, "title": "Mitschrift", "body": sentence * 6} for note in notes])
        session.execute(insert(Assignment), [
            {"source": "moodle", "source_key": str(index), "course_id": courses[index % 30],
             "title": f"Übungsblatt {index}", "description": sentence * 4} for index in range(600)])
        session.execute(insert(Announcement), [
            {"source": "moodle", "source_key": str(index), "course_id": courses[index % 30],
             "title": f"Ankündigung {index}", "body": sentence * 4} for index in range(600)])
        session.execute(insert(CalendarEvent), [
            {"source": "manual", "source_key": str(index), "course_id": courses[index % 30],
             "title": f"Vorlesung {index % 60}", "starts_at": NOW + timedelta(hours=index - 1500)}
            for index in range(3000)])
        session.execute(insert(Task), [
            {"id": str(uuid4()), "title": f"Rekursion Aufgabe {index}", "notes": sentence} for index in range(500)])
        session.commit()
    # Measure the complete search: a generous budget, so nothing is cut off to look fast.
    search = RankedSearchService(RankedSearchRepository(database, settings), budget=30)
    slowest = 0.0
    for request in (RankedRequest("rekursion"), RankedRequest("rek beispiel"),
                    RankedRequest("ubungsblatt 42"), RankedRequest("vorl", titles_only=True),
                    RankedRequest(filters=Filters(course_id=courses[0]))):
        started = time.perf_counter()
        result = search.search(request)
        slowest = max(slowest, time.perf_counter() - started)
        assert result.hits and not result.partial, request
    assert slowest < ANSWER_WITHIN_SECONDS, f"slowest answer took {slowest:.2f} s"


class SteppingClock:
    """Advances by one second per reading, so a budget ends after a known number of checks."""

    def __init__(self):
        self.now = 0.0

    def __call__(self):
        self.now += 1.0
        return self.now


def test_an_exhausted_budget_returns_what_was_found_and_says_what_is_missing(database, settings):
    with database() as session:
        seed_every_kind(session)
    repository = RankedSearchRepository(database, settings)
    nothing = RankedSearchService(repository, budget=0).search(RankedRequest("rekursion"))
    assert nothing.partial and nothing.hits == []
    assert {"course", "note", "document"} <= set(nothing.skipped)
    # The clock allows the first sources only; their titles survive.
    some = RankedSearchService(repository, budget=8, clock=SteppingClock()).search(RankedRequest("rekursion"))
    assert some.partial and some.hits
    assert "course" not in some.skipped and "mail" in some.skipped
    complete = RankedSearchService(repository, budget=30).search(RankedRequest("rekursion"))
    assert not complete.partial and len(complete.hits) == 19


def test_a_running_query_is_interrupted_and_the_connection_stays_usable(database, settings):
    with database() as session:
        course = add_course(session)
        for index in range(1500):
            add_note(session, course, f"Titel {index}", "Rekursion " * 20)
        session.commit()
    repository = RankedSearchRepository(database, settings)
    expired = [False]
    terms = Terms(("rekursion",), True, '"rekursion"*')
    with repository.reader(lambda: expired[0]) as reader:
        expired[0] = True
        with pytest.raises(BudgetExceeded):
            reader.bodies("note", terms, Filters(), 30)
        expired[0] = False
        assert len(reader.bodies("note", terms, Filters(), 30)) == 30
    # The handler is removed again; later work on pooled connections is unaffected.
    with database() as session:
        assert session.scalar(text("SELECT count(*) FROM notes_fts WHERE notes_fts MATCH 'rekursion'")) == 1500
