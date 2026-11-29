# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import UTC, datetime

from pydantic import BaseModel

from app.assignments.progress import (
    Choice,
    ProgressOrigin,
    ProgressStatus,
    confirmed,
    effective,
)
from app.submissions.service import submission_evidence
from app.timeutil import as_utc

# The same state in the three-step property that saved views and the agent read.
PROPERTY_STATUS: dict[ProgressStatus, str] = {
    "not_started": "open", "in_progress": "working", "submitted": "done", "graded": "done"}


class ProgressMissing(LookupError):
    pass


class ProgressConflict(RuntimeError):
    pass


class ProgressView(BaseModel):
    assignment_id: int
    status: ProgressStatus
    origin: ProgressOrigin
    revision: int
    updated_at: datetime | None
    moodle_status: str | None
    moodle_checked_at: datetime | None


class ProgressService:
    def __init__(self, repository, coordinator, settings):
        self.repository = repository
        self.coordinator = coordinator
        self.settings = settings

    def view(self, assignment_id: int) -> ProgressView:
        if not self.repository.exists(assignment_id):
            raise ProgressMissing("Aufgabe nicht gefunden")
        row = self.repository.find(assignment_id)
        check = submission_evidence(self.settings, assignment_id, self.repository.mirrored_submission(assignment_id))
        choice = Choice(row.status, row.evidence) if row else None
        status, origin = effective(choice, confirmed(check.status if check else None))
        return ProgressView(assignment_id=assignment_id, status=status, origin=origin,
                            revision=row.revision if row else 0,
                            updated_at=as_utc(row.updated_at) if row else None,
                            moodle_status=check.status if check else None,
                            moodle_checked_at=as_utc(check.checked_at) if check else None)

    def change(self, assignment_id: int, expected_revision: int, status: ProgressStatus) -> ProgressView:
        self.coordinator.assert_writer()
        if not self.repository.exists(assignment_id):
            raise ProgressMissing("Aufgabe nicht gefunden")
        check = submission_evidence(self.settings, assignment_id, self.repository.mirrored_submission(assignment_id))
        saved = self.repository.save(assignment_id, expected_revision, status,
                                     confirmed(check.status if check else None),
                                     PROPERTY_STATUS[status], self.coordinator.assert_writer)
        if not saved:
            raise ProgressConflict("Der Abgabestatus wurde inzwischen geändert. Bitte neu laden.")
        return self.view(assignment_id)


class AssignmentService:
    def __init__(self, repository, coordinator):
        self.repository = repository
        self.coordinator = coordinator

    def confirm(self, assignment_id, payload):
        self.coordinator.assert_writer()
        if payload.due_at.tzinfo is None:
            raise ValueError("Der Termin muss eine Zeitzone enthalten.")
        expected = payload.expected_due_at
        if expected is not None and expected.tzinfo is None:
            raise ValueError("Der bisherige Termin muss eine Zeitzone enthalten.")
        self.repository.confirm(assignment_id, payload.due_at.astimezone(UTC),
                                expected.astimezone(UTC) if expected else None,
                                payload.delivery, self.coordinator)
