# SPDX-License-Identifier: AGPL-3.0-or-later
"""Only synthetic historical databases exercise the identifier migration."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import select, text

from alembic import command
from app.db.models import Jot, Note
from app.db.session import make_engine, make_session_factory

BEFORE = "ffa1b7c3d9e4"  # pragma: allowlist secret -- public schema ID


def _historical_database(settings, coordinator):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, BEFORE)
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO courses(id, source, source_id, name, is_active, download_other_groups) "
                                "VALUES(1,'moodle','1','Mathematik',1,0)"))
        # Inserted out of order: the numbers follow the creation date, not the row order.
        for identifier, created, deleted in (("note-c", "2026-03-01", None), ("note-a", "2026-01-01", None),
                                             ("note-b", "2026-02-01", "2026-02-02 00:00:00")):
            connection.execute(text(
                "INSERT INTO notes(id, course_id, title, current_revision, created_at, updated_at, deleted_at) "
                "VALUES(:id, 1, :id, 1, :created, :created, :deleted)"),
                {"id": identifier, "created": f"{created} 00:00:00", "deleted": deleted})
        connection.execute(text("INSERT INTO jots(id, kind, body, created_at, updated_at) "
                                "VALUES('jot-a','thought','Alt','2026-01-05 00:00:00','2026-01-05 00:00:00')"))
    triggers = _triggers(engine)
    engine.dispose()
    return config, triggers


def _triggers(engine) -> list[str]:
    with engine.connect() as connection:
        return list(connection.execute(text(
            "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('notes','jots') ORDER BY name"
        )).scalars())


def test_existing_entries_are_numbered_by_age_and_new_ones_continue(settings, coordinator):
    config, triggers = _historical_database(settings, coordinator)
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        assert connection.execute(text("SELECT id, number FROM notes ORDER BY number")).all() == [
            ("note-a", 1), ("note-b", 2), ("note-c", 3)]
        assert connection.execute(text("SELECT number, incorporated_at FROM jots")).one() == (1, None)
        assert dict(connection.execute(text("SELECT prefix, last_number FROM entry_counters")).all()) == {
            "NOT": 3, "JOT": 1}
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    assert _triggers(engine) == triggers
    factory = make_session_factory(engine)
    with factory() as session:
        session.add(Note(id="note-d", course_id=1, title="Neu", current_revision=1))
        session.add(Jot(id="jot-b", kind="thought", body="Neu"))
        session.commit()
        assert session.scalar(select(Note.number).where(Note.id == "note-d")) == 4
        assert session.scalar(select(Jot.number).where(Jot.id == "jot-b")) == 2
    engine.dispose()


def test_empty_database_starts_at_one_and_downgrade_keeps_the_entries(settings, coordinator):
    config, _ = _historical_database(settings, coordinator)
    command.upgrade(config, "head")
    command.downgrade(config, BEFORE)
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM notes")).scalar_one() == 3
        assert connection.execute(text("SELECT count(*) FROM jots WHERE number IS NOT NULL")).scalar_one() == 1
    engine.dispose()
