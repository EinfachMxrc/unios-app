# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read and write personal tasks. Business rules live in the service."""

from sqlalchemy import func, select, update
from sqlalchemy.orm import aliased

from app.db.models import Course, Task
from app.db.trash import INCLUDE_TRASHED

Row = tuple[Task, str | None]


def _with_course():
    return select(Task, Course.name).outerjoin(Course, Course.id == Task.course_id)


class TaskRepository:
    def __init__(self, factory):
        self.factory = factory

    def listing(self, done_limit: int) -> list[Row]:
        """Unfinished tasks, then the latest finished ones, then every subtask of those listed."""
        top = _with_course().where(Task.parent_id.is_(None))
        child = aliased(Task)
        has_open_subtask = select(child.id).where(
            child.parent_id == Task.id, child.status != "done", child.deleted_at.is_(None)).exists()
        with self.factory() as session:
            unfinished = session.execute(top.where(Task.status != "done").order_by(
                Task.due_on.is_(None), Task.due_on, Task.position, Task.created_at)).all()
            done = list(session.execute(top.where(Task.status == "done")
                                        .order_by(Task.completed_at.desc()).limit(done_limit)).all())
            shown = {row[0].id for row in done}
            # A finished task with open subtasks must not drop out of sight.
            kept = [row for row in session.execute(top.where(Task.status == "done", has_open_subtask)).all()
                    if row[0].id not in shown]
            parents = [*unfinished, *done, *kept]
            children = session.execute(
                _with_course().where(Task.parent_id.in_([row[0].id for row in parents]))
                .order_by(Task.position, Task.created_at)).all()
            return [(row[0], row[1]) for row in [*parents, *children]]

    def find(self, task_id: str) -> Row | None:
        """Also finds a trashed task, so a repeated create cannot collide with it."""
        with self.factory() as session:
            row = session.execute(_with_course().where(Task.id == task_id)
                                  .execution_options(**INCLUDE_TRASHED)).first()
            return None if row is None else (row[0], row[1])

    def subtask_statuses(self, task_id: str) -> list[str]:
        with self.factory() as session:
            return list(session.scalars(select(Task.status).where(Task.parent_id == task_id)))

    def sibling_ids(self, parent_id: str | None) -> list[str]:
        """Tasks sharing a parent, in their manual order."""
        with self.factory() as session:
            return list(session.scalars(select(Task.id).where(Task.parent_id == parent_id)
                                        .order_by(Task.position, Task.created_at, Task.id)))

    def course_exists(self, course_id: int) -> bool:
        with self.factory() as session:
            return session.get(Course, course_id) is not None

    def add(self, task: Task) -> None:
        """Appends the task behind its siblings."""
        with self.factory() as session:
            last = session.scalar(select(func.max(Task.position)).where(Task.parent_id == task.parent_id))
            task.position = (last or 0) + 1
            session.add(task)
            session.commit()

    def update(self, task_id: str, expected_revision: int, values: dict,
               order: list[str] | None = None) -> bool:
        """Compare-and-swap on the revision; False means someone else saved first.

        ``order`` renumbers the siblings in the same transaction. A changed place is
        not an edit, so the other tasks keep their revision.
        """
        with self.factory() as session:
            changed = session.scalar(update(Task)
                                     .where(Task.id == task_id, Task.revision == expected_revision,
                                            Task.deleted_at.is_(None))
                                     .values(**values, revision=expected_revision + 1)
                                     .returning(Task.id))
            if changed is None:
                return False
            for position, sibling in enumerate(order or [], start=1):
                session.execute(update(Task).where(Task.id == sibling, Task.position != position)
                                .values(position=position))
            session.commit()
            return True
