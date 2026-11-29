# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read deadlines, assignments and the student's states in one session."""

from typing import NamedTuple

from sqlalchemy import select

from app.db.models import (
    Assignment,
    AssignmentProgress,
    AssignmentSubmission,
    Course,
    Deadline,
    ObjectMetadata,
)


class DeadlineRows(NamedTuple):
    deadlines: list[Deadline]
    assignments: dict[int, Assignment]
    courses: dict[int, Course]
    progress: dict[int, AssignmentProgress]
    submissions: dict[int, AssignmentSubmission]
    # Personal state of deadlines that belong to no assignment, by deadline id.
    deadline_states: dict[str, str]


class DeadlineOverviewRepository:
    def __init__(self, factory):
        self.factory = factory

    def rows(self) -> DeadlineRows:
        with self.factory() as session:
            deadlines = list(session.scalars(select(Deadline).order_by(Deadline.due_at, Deadline.id)))
            assignments = {item.id: item for item in session.scalars(select(Assignment))}
            courses = {item.id: item for item in session.scalars(select(Course))}
            progress = {item.assignment_id: item for item in session.scalars(select(AssignmentProgress))}
            properties = session.scalars(select(ObjectMetadata).where(ObjectMetadata.object_type == "deadline"))
            states = {item.object_id: item.workflow_status for item in properties if item.workflow_status}
            submissions = {item.assignment_id: item for item in session.scalars(select(AssignmentSubmission))}
            return DeadlineRows(deadlines, assignments, courses, progress, submissions, states)
