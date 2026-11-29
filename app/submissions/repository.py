# SPDX-License-Identifier: AGPL-3.0-or-later
"""The latest known hand-in state per assignment, one row each."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.base import RemoteSubmission
from app.db.models import AssignmentSubmission, utc_now
from app.submissions.service import SubmissionCheck


def _row(session: Session, assignment_id: int) -> AssignmentSubmission:
    row = session.scalar(select(AssignmentSubmission).where(
        AssignmentSubmission.assignment_id == assignment_id))
    if row is None:
        row = AssignmentSubmission(assignment_id=assignment_id, status="unclear")
        session.add(row)
    return row


def _from_timestamp(value: int | None) -> datetime | None:
    return datetime.fromtimestamp(value, UTC) if value else None


def store_submission_state(session: Session, assignment_id: int, state: RemoteSubmission) -> None:
    row = _row(session, assignment_id)
    # An unclear answer never replaces something Moodle stated clearly before.
    if state.status == "unclear" and row.status != "unclear":
        return
    row.status = state.status
    row.grade = state.grade
    row.feedback = state.feedback
    row.submitted_at = _from_timestamp(state.submitted_timestamp)
    row.extension_at = _from_timestamp(state.extension_timestamp)
    row.checked_at = utc_now()


def store_check(session: Session, check: SubmissionCheck) -> None:
    """Keep the course overview in step with a check the user started."""
    row = _row(session, check.assignment_id)
    if check.status == "unclear" and row.status != "unclear":
        return
    if check.status not in {"submitted", "graded"}:
        row.submitted_at = None
    row.status = check.status
    row.grade = check.grade[:200] if check.grade else None
    row.feedback = check.feedback
    row.extension_at = check.extension_at
    row.checked_at = check.checked_at
