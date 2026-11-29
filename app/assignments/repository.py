# SPDX-License-Identifier: AGPL-3.0-or-later
from sqlalchemy import select, update
from sqlalchemy.dialects.sqlite import insert

from app.db.models import (
    Assignment,
    AssignmentProgress,
    AssignmentSubmission,
    Deadline,
    ObjectMetadata,
    utc_now,
)
from app.timeutil import as_utc


class AssignmentRepository:
    def __init__(self, factory):
        self.factory = factory

    def unresolved(self):
        with self.factory() as session:
            return session.scalars(select(Assignment).where(
                Assignment.due_at.is_(None), Assignment.removed_upstream.is_(False),
                Assignment.due_note != "")).all()

    def confirm(self, assignment_id, due_at, expected_due_at, delivery, coordinator):
        with self.factory() as session:
            item = session.get(Assignment, assignment_id)
            if item is None or item.removed_upstream:
                raise LookupError("Aufgabe nicht gefunden")
            current = as_utc(item.due_at) if item.due_at else None
            if current != expected_due_at:
                raise ValueError("Der Termin wurde inzwischen geändert. Bitte neu laden.")
            item.due_at = due_at
            item.due_override = True
            item.due_origin = "confirmed"
            item.delivery = delivery
            deadline = session.scalar(select(Deadline).where(
                Deadline.source == item.source, Deadline.source_key == item.source_key))
            if deadline is None:
                deadline = Deadline(source=item.source, source_key=item.source_key, title=item.title, due_at=due_at)
                session.add(deadline)
            deadline.title = item.title
            deadline.due_at = due_at
            deadline.course_id = item.course_id
            deadline.assignment_id = item.id
            deadline.url = item.url
            deadline.removed_upstream = False
            coordinator.assert_writer()
            session.commit()


class ProgressRepository:
    def __init__(self, factory):
        self.factory = factory

    def exists(self, assignment_id: int) -> bool:
        with self.factory() as session:
            return session.get(Assignment, assignment_id) is not None

    def find(self, assignment_id: int) -> AssignmentProgress | None:
        with self.factory() as session:
            return session.get(AssignmentProgress, assignment_id)

    def mirrored_submission(self, assignment_id: int) -> AssignmentSubmission | None:
        with self.factory() as session:
            return session.scalar(select(AssignmentSubmission).where(
                AssignmentSubmission.assignment_id == assignment_id))

    def save(self, assignment_id: int, expected_revision: int, status: str, evidence: str | None,
             property_status: str, before_commit) -> bool:
        """Compare-and-swap on the revision; False means someone else saved first.

        ``property_status`` keeps the assignment's property row in step, in the
        same transaction, for the readers that only know that column.
        """
        with self.factory() as session:
            values = {"status": status, "evidence": evidence, "updated_at": utc_now()}
            if expected_revision == 0:
                inserted = session.scalar(insert(AssignmentProgress)
                                          .values(assignment_id=assignment_id, revision=1, **values)
                                          .on_conflict_do_nothing()
                                          .returning(AssignmentProgress.assignment_id))
                if inserted is None:
                    return False
            else:
                changed = session.scalar(update(AssignmentProgress)
                                         .where(AssignmentProgress.assignment_id == assignment_id,
                                                AssignmentProgress.revision == expected_revision)
                                         .values(**values, revision=expected_revision + 1)
                                         .returning(AssignmentProgress.assignment_id))
                if changed is None:
                    return False
            properties = session.scalar(select(ObjectMetadata).where(
                ObjectMetadata.object_type == "assignment", ObjectMetadata.object_id == str(assignment_id)))
            if properties is None:
                properties = ObjectMetadata(object_type="assignment", object_id=str(assignment_id), revision=0)
                session.add(properties)
            if properties.workflow_status != property_status:
                properties.workflow_status = property_status
                properties.revision += 1
                properties.updated_at = values["updated_at"]
            before_commit()
            session.commit()
            return True
