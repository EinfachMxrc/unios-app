# SPDX-License-Identifier: AGPL-3.0-or-later

"""Tasks written down before subtasks existed keep their data and get an order."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import text

from alembic import command
from app.db.session import make_engine

BEFORE = "ffa1b7c3d9e4"  # pragma: allowlist secret -- public schema ID


def test_existing_tasks_keep_their_text_and_get_a_stable_order(settings, coordinator):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, BEFORE)
    engine = make_engine(settings, coordinator)
    insert = text("INSERT INTO tasks (id, title, notes, status, revision, created_at, updated_at) "
                  "VALUES (:id, :title, '', 'open', 1, :created, :created)")
    with engine.begin() as connection:
        connection.execute(insert, {"id": "b", "title": "Zweite", "created": "2026-11-02 10:00:00"})
        connection.execute(insert, {"id": "a", "title": "Erste", "created": "2026-11-01 10:00:00"})
    engine.dispose()
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        rows = connection.execute(
            text("SELECT title, position, labels, parent_id FROM tasks ORDER BY position")).all()
    assert [tuple(row) for row in rows] == [("Erste", 1, "[]", None), ("Zweite", 2, "[]", None)]
    engine.dispose()
    command.downgrade(config, BEFORE)
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM tasks")).scalar_one() == 2
    engine.dispose()
