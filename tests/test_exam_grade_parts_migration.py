# SPDX-License-Identifier: AGPL-3.0-or-later
"""Only synthetic historical databases exercise the additive exam and grade migration."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import inspect, text

from alembic import command
from app.db.session import make_engine

BEFORE = "ffa1b7c3d9e4"  # pragma: allowlist secret -- public schema ID


def _historical_database(settings, coordinator) -> Config:
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, BEFORE)
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO exams(id, source_key, title, exam_at) "
                                "VALUES(3, 'primuss:old', 'Alte Prüfung', '2026-02-01 08:00:00')"))
        connection.execute(text("INSERT INTO exam_registrations(id, exam_id, status, checked_at) "
                                "VALUES(4, 3, 'registered', '2026-01-01 08:00:00')"))
        connection.execute(text(
            "INSERT INTO academic_modules(id, source, source_key, title, ects_hundredths, status, revision, "
            "created_at, updated_at) VALUES(5, 'manual', 'old', 'Altes Modul', 500, 'passed', 2, "
            "'2026-01-01 00:00:00', '2026-01-02 00:00:00')"))
        connection.execute(text(
            "INSERT INTO academic_module_revisions(id, module_id, revision, snapshot, changed_at) "
            "VALUES(6, 5, 2, '{}', '2026-01-02 00:00:00')"))
    engine.dispose()
    return config


def test_upgrade_keeps_exams_and_modules_and_sets_defaults(settings, coordinator):
    config = _historical_database(settings, coordinator)
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        exam = connection.execute(text(
            "SELECT title, status, location, revision, archived_at FROM exams WHERE id=3")).one()
        assert tuple(exam) == ("Alte Prüfung", "upcoming", None, 1, None)
        module = connection.execute(text(
            "SELECT title, ects_hundredths, status, revision, course_id FROM academic_modules WHERE id=5")).one()
        assert tuple(module) == ("Altes Modul", 500, "passed", 2, None)
        assert connection.execute(text("SELECT COUNT(*) FROM academic_module_revisions")).scalar_one() == 1
        assert connection.execute(text("SELECT exam_id FROM exam_registrations")).scalar_one() == 3
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
        tables = set(inspect(connection).get_table_names())
        assert {"exam_decks", "grade_components"} <= tables
    engine.dispose()


def test_downgrade_returns_to_the_previous_schema(settings, coordinator):
    config = _historical_database(settings, coordinator)
    command.upgrade(config, "head")
    command.downgrade(config, BEFORE)
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        inspector = inspect(connection)
        assert "grade_components" not in inspector.get_table_names()
        assert "status" not in {column["name"] for column in inspector.get_columns("exams")}
        assert "course_id" not in {column["name"] for column in inspector.get_columns("academic_modules")}
        assert connection.execute(text("SELECT title FROM academic_modules")).scalar_one() == "Altes Modul"
    engine.dispose()
