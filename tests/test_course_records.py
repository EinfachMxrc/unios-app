# SPDX-License-Identifier: AGPL-3.0-or-later
"""Hand-in states, gradebooks, task files and forum posts, read from a fake Moodle."""

from sqlalchemy import select

from app.connectors.moodle import client as moodle_client
from app.connectors.moodle.records import (
    parse_grade_items,
    parse_remote_submission,
    plain_text,
)
from app.db.models import (
    Announcement,
    Assignment,
    AssignmentAttachment,
    AssignmentSubmission,
    ConnectorHealth,
    CourseGradeItem,
    Resource,
    ResourceVersion,
)
from app.notify.service import Notifier
from app.submissions.service import parse_submission
from app.sync.engine import SyncEngine
from tests.test_moodle_sync import FixtureMoodle

ATTACHMENT = "/webservice/pluginfile.php/30/mod_assign/introattachment/0/Aufgabenblatt.pdf"

SUBMISSION = {
    "lastattempt": {"submission": {"id": 5, "status": "submitted", "timemodified": 1_727_100_000},
                    "graded": True, "extensionduedate": 0},
    "feedback": {"gradefordisplay": "92,00&nbsp;/&nbsp;100,00", "plugins": [
        {"type": "comments", "editorfields": [
            {"name": "comments", "text": "<p>Saubere Schleife.</p><script>alert(1)</script>"}]}]},
}

GRADES = {"usergrades": [{"courseid": 101, "gradeitems": [
    {"id": 1, "itemname": "Schleifen üben", "itemtype": "mod", "itemmodule": "assign", "iteminstance": 701,
     "gradeformatted": "92,00", "rangeformatted": "0&ndash;100", "percentageformatted": "92,00 %",
     "weightformatted": "-", "feedback": "<p>Gut gelöst</p>", "gradedategraded": 1_727_200_000},
    {"id": 2, "itemname": "Test 1", "itemtype": "mod", "itemmodule": "quiz", "iteminstance": 9,
     "gradeformatted": "-", "rangeformatted": "0&ndash;10", "feedback": ""},
    {"id": 3, "itemname": None, "itemtype": "course", "itemmodule": None, "iteminstance": 101,
     "gradeformatted": "88,50", "rangeformatted": "0&ndash;100", "percentageformatted": "88,50 %"},
]}], "warnings": []}


def fixture(settings) -> FixtureMoodle:
    moodle = FixtureMoodle(settings)
    moodle.responses["core_webservice_get_site_info"]["functions"] += [
        {"name": "mod_assign_get_submission_status"}, {"name": "gradereport_user_get_grade_items"}]
    moodle.responses["mod_assign_get_submission_status"] = SUBMISSION
    moodle.responses["gradereport_user_get_grade_items"] = GRADES
    moodle.contents[101][0]["modules"].append(
        {"id": 504, "instance": 701, "modname": "assign", "name": "Schleifen üben",
         "url": "https://moodle.example.invalid/mod/assign/view.php?id=504", "contents": []})
    assignment = moodle.responses["mod_assign_get_assignments"]["courses"][0]["assignments"][0]
    assignment["introattachments"] = [
        {"filename": "Aufgabenblatt.pdf", "fileurl": f"https://moodle.example.invalid{ATTACHMENT}",
         "filesize": 12, "timemodified": 1_727_000_000, "mimetype": "application/pdf"},
        {"filename": "fremd.pdf", "fileurl": "https://other.example.invalid/fremd.pdf", "filesize": 1},
    ]
    moodle.files[ATTACHMENT] = b"%PDF-attach!"
    discussion = moodle.responses["mod_forum_get_forum_discussions"]["discussions"][0]
    discussion.update({"userfullname": "Prof. Beispiel", "numreplies": 3, "discussion": 801})
    return moodle


def engine_for(factory, settings, coordinator, moodle) -> SyncEngine:
    return SyncEngine(factory, settings, [moodle.connector], Notifier(settings, coordinator), coordinator)


def test_sync_mirrors_hand_in_state_gradebook_task_files_and_forum_details(settings, factory, coordinator):
    moodle = fixture(settings)
    engine = engine_for(factory, settings, coordinator, moodle)
    engine.run()
    engine.run()
    with factory() as session:
        assignment = session.scalar(select(Assignment))
        state = session.scalar(select(AssignmentSubmission))
        assert (state.assignment_id, state.status) == (assignment.id, "graded")
        assert state.grade == "92,00 / 100,00"
        assert state.feedback == "Saubere Schleife."
        assert state.submitted_at is not None and state.extension_at is None

        items = session.scalars(select(CourseGradeItem).where(CourseGradeItem.course_id == assignment.course_id)
                                .order_by(CourseGradeItem.position)).all()
        assert [item.item_type for item in items] == ["mod", "mod", "course"]
        assert items[0].assignment_id == assignment.id
        assert (items[0].grade, items[0].grade_range, items[0].feedback) == ("92,00", "0–100", "Gut gelöst")
        assert items[0].weight is None and items[1].grade is None
        assert items[2].percentage == "88,50 %"

        link = session.scalar(select(AssignmentAttachment))
        attached = session.get(Resource, link.resource_id)
        assert link.assignment_id == assignment.id and attached.name == "Aufgabenblatt.pdf"
        assert session.scalar(select(ResourceVersion).where(ResourceVersion.resource_id == attached.id)).size == 12
        assert not session.scalars(select(Resource).where(Resource.name == "fremd.pdf")).all()

        post = session.scalar(select(Announcement))
        assert (post.forum_name, post.author, post.replies) == ("Ankündigungen", "Prof. Beispiel", 3)
    # Only read requests reach the university.
    assert not [name for name, _ in moodle.calls if any(word in name for word in ("save", "submit_for", "update_grade"))]


def test_discussion_without_address_gets_one_on_the_configured_moodle(settings, factory, coordinator):
    moodle = fixture(settings)
    del moodle.responses["mod_forum_get_forum_discussions"]["discussions"][0]["url"]
    engine_for(factory, settings, coordinator, moodle).run()
    with factory() as session:
        assert session.scalar(select(Announcement)).url == (
            "https://moodle.example.invalid/mod/forum/discuss.php?d=801")


def test_hidden_gradebook_and_task_keep_known_records_and_the_sync_healthy(settings, factory, coordinator):
    moodle = fixture(settings)
    # The foreign attachment of the shared fixture is a warning of its own.
    moodle.responses["mod_assign_get_assignments"]["courses"][0]["assignments"][0]["introattachments"].pop()
    engine = engine_for(factory, settings, coordinator, moodle)
    engine.run()
    denied = {"exception": "required_capability_exception", "errorcode": "accessexception", "message": "Nope"}
    moodle.responses["gradereport_user_get_grade_items"] = denied
    moodle.responses["mod_assign_get_submission_status"] = denied
    run = engine.run()
    assert run.status == "success"
    with factory() as session:
        assert session.scalar(select(AssignmentSubmission)).status == "graded"
        assert len(session.scalars(select(CourseGradeItem).where(CourseGradeItem.removed_upstream.is_(False))).all()) >= 3
        message = session.scalar(select(ConnectorHealth)).message
        assert "Noten in" in message and "Abgabestatus" in message


def test_vanished_grade_line_is_flagged_and_unclear_state_changes_nothing(settings, factory, coordinator):
    moodle = fixture(settings)
    engine = engine_for(factory, settings, coordinator, moodle)
    engine.run()
    moodle.responses["gradereport_user_get_grade_items"] = {
        "usergrades": [{"gradeitems": GRADES["usergrades"][0]["gradeitems"][:1]}]}
    moodle.responses["mod_assign_get_submission_status"] = {"warnings": [{"warningcode": "1"}]}
    engine.run()
    with factory() as session:
        flags = {item.source_key: item.removed_upstream for item in session.scalars(select(CourseGradeItem).where(
            CourseGradeItem.source_key.like("101:%")))}
        assert flags == {"101:1": False, "101:2": True, "101:3": True}
        assert session.scalar(select(AssignmentSubmission)).status == "graded"


def test_attachments_survive_a_run_without_the_task_list(settings, factory, coordinator):
    moodle = fixture(settings)
    engine = engine_for(factory, settings, coordinator, moodle)
    engine.run()
    moodle.responses["mod_assign_get_assignments"] = {
        "exception": "moodle_exception", "errorcode": "unavailable", "message": "later"}
    engine.run()
    with factory() as session:
        link = session.scalar(select(AssignmentAttachment))
        assert session.get(Resource, link.resource_id).removed_upstream is False


def test_old_tasks_are_not_asked_again_and_the_number_of_requests_is_capped(settings, factory, coordinator,
                                                                            monkeypatch):
    moodle = fixture(settings)
    tasks = moodle.responses["mod_assign_get_assignments"]["courses"][0]["assignments"]
    tasks.extend({"id": 710 + number, "name": f"Blatt {number}", "duedate": due}
                 for number, due in enumerate((1_000_000_000, 2_200_000_100, 2_200_000_200)))
    moodle.contents[101][0]["modules"].extend(
        {"id": 600 + number, "instance": 710 + number, "modname": "assign", "name": f"Blatt {number}"}
        for number in range(3))
    monkeypatch.setattr(moodle_client, "MAX_SUBMISSION_CHECKS", 2)
    engine_for(factory, settings, coordinator, moodle).run()
    asked = [parameters["assignid"] for name, parameters in moodle.calls
             if name == "mod_assign_get_submission_status"]
    assert len(asked) == 2 and 710 not in asked


def test_repeated_failures_stop_asking(settings, factory, coordinator):
    moodle = fixture(settings)
    tasks = moodle.responses["mod_assign_get_assignments"]["courses"][0]["assignments"]
    tasks.extend({"id": 720 + number, "name": f"Blatt {number}", "duedate": 2_200_000_000} for number in range(6))
    moodle.contents[101][0]["modules"].extend(
        {"id": 620 + number, "instance": 720 + number, "modname": "assign", "name": f"Blatt {number}"}
        for number in range(6))
    moodle.responses["mod_assign_get_submission_status"] = {
        "exception": "moodle_exception", "errorcode": "broken", "message": "no"}
    engine_for(factory, settings, coordinator, moodle).run()
    assert sum(name == "mod_assign_get_submission_status" for name, _ in moodle.calls) == 3


def test_connection_without_the_functions_asks_for_neither(settings, factory, coordinator):
    moodle = FixtureMoodle(settings)
    engine_for(factory, settings, coordinator, moodle).run()
    assert not [name for name, _ in moodle.calls if "gradereport" in name or "submission_status" in name]


def test_submission_answers_are_read_conservatively():
    assert parse_remote_submission({}).status == "unclear"
    assert parse_remote_submission({"lastattempt": {"graded": False}}).status == "none"
    assert parse_remote_submission({"lastattempt": {"graded": True}}).status == "graded"
    draft = parse_remote_submission({"lastattempt": {"submission": {"status": "draft", "timemodified": 5}}})
    assert (draft.status, draft.submitted_timestamp) == ("draft", None)
    team = parse_remote_submission({"lastattempt": {
        "submission": {"status": "new"}, "teamsubmission": {"status": "submitted", "timemodified": 7}}})
    assert (team.status, team.submitted_timestamp) == ("submitted", 7)
    assert parse_remote_submission({"lastattempt": {"submission": {"status": "reopened"}}}).status == "unclear"


def test_manual_check_reads_a_team_hand_in_like_the_sync_does():
    payload = {"lastattempt": {"submission": {"id": 1, "status": "new"},
                               "teamsubmission": {"id": 2, "status": "submitted", "timemodified": 7}}}
    check, submission = parse_submission(Assignment(id=1, due_at=None), payload)
    assert check.status == "submitted" and submission["id"] == 2


def test_untrustworthy_gradebooks_are_ignored_and_hidden_grades_stay_hidden():
    assert parse_grade_items({"exception": "x"}, "1") is None
    assert parse_grade_items({"usergrades": [{"gradeitems": [{"itemname": "ohne id"}]}]}, "1") is None
    assert parse_grade_items({"usergrades": []}, "1") == []
    hidden = parse_grade_items({"usergrades": [{"gradeitems": [
        {"id": 4, "itemtype": "mod", "gradeishidden": True, "gradeformatted": "1,0", "feedback": "geheim"}]}]}, "1")
    assert hidden[0].grade is None and hidden[0].feedback is None
    assert plain_text("<p>Eins</p><p>Zwei&nbsp;drei</p>", 100) == "Eins\nZwei drei"
