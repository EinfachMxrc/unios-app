# SPDX-License-Identifier: AGPL-3.0-or-later
"""Only a synthetic historical database exercises the additive course migration."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import inspect, text

from alembic import command
from app.db.models import Base
from app.db.session import make_engine

NEW_TABLES = ("assignment_submissions", "assignment_attachments", "course_grade_items")


def test_upgrade_keeps_posts_matches_the_models_and_can_be_undone(settings, coordinator):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["settings"] = settings
    config.attributes["host_coordinator"] = coordinator
    command.upgrade(config, "ffa1b7c3d9e4")
    engine = make_engine(settings, coordinator)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO courses(id,source,source_id,name,download_other_groups,is_active) "
                                "VALUES(3,'moodle','1','Beispielkurs',1,1)"))
        connection.execute(text("INSERT INTO announcements(id,source,source_key,course_id,title,body) "
                                "VALUES(4,'moodle','1:2',3,'Alt','Text')"))
    engine.dispose()
    command.upgrade(config, "head")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        old = connection.execute(text("SELECT title,body,forum_name,author,replies FROM announcements")).one()
        assert tuple(old) == ("Alt", "Text", None, None, None)
        schema = inspect(connection)
        for name in (*NEW_TABLES, "announcements"):
            assert {column["name"] for column in schema.get_columns(name)} == {
                column.name for column in Base.metadata.tables[name].columns}, name
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    engine.dispose()
    command.downgrade(config, "ffa1b7c3d9e4")
    engine = make_engine(settings, coordinator)
    with engine.connect() as connection:
        assert not set(NEW_TABLES) & set(inspect(connection).get_table_names())
        assert connection.execute(text("SELECT title FROM announcements")).scalar_one() == "Alt"
    engine.dispose()
