# SPDX-License-Identifier: AGPL-3.0-or-later
"""Mirror the gradebook and the attachment links of one course during a sync."""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.base import RemoteCourse
from app.db.models import (
    Assignment,
    AssignmentAttachment,
    Course,
    CourseGradeItem,
    Resource,
    utc_now,
)


def _assignment_ids(session: Session, source: str, keys: set[str]) -> dict[str, int]:
    if not keys:
        return {}
    return {key: identifier for key, identifier in session.execute(
        select(Assignment.source_key, Assignment.id).where(
            Assignment.source == source, Assignment.source_key.in_(keys)))}


def link_attachments(session: Session, source: str, remote: RemoteCourse) -> None:
    wanted = {item.key: item.assignment_key for item in remote.resources if item.assignment_key}
    if not wanted:
        return
    session.flush()
    assignments = _assignment_ids(session, source, set(wanted.values()))
    # A file that could not be stored has no resource yet and is linked next time.
    resources = session.execute(select(Resource.source_key, Resource.id).where(
        Resource.source == source, Resource.source_key.in_(wanted))).all()
    links = {item.resource_id: item for item in session.scalars(select(AssignmentAttachment).where(
        AssignmentAttachment.resource_id.in_([identifier for _key, identifier in resources])))}
    for key, resource_id in resources:
        assignment_id = assignments.get(wanted[key])
        if assignment_id is None:
            continue
        link = links.get(resource_id)
        if link is None:
            session.add(AssignmentAttachment(assignment_id=assignment_id, resource_id=resource_id))
        else:
            link.assignment_id = assignment_id


def store_grade_items(session: Session, source: str, course: Course, remote: RemoteCourse) -> None:
    if remote.grades is None:
        return
    session.flush()
    known = {item.source_key: item for item in session.scalars(select(CourseGradeItem).where(
        CourseGradeItem.source == source, CourseGradeItem.course_id == course.id))}
    assignments = _assignment_ids(session, source, {item.assignment_key for item in remote.grades
                                                    if item.assignment_key})
    seen: set[str] = set()
    for item in remote.grades:
        seen.add(item.key)
        row = known.get(item.key)
        if row is None:
            row = CourseGradeItem(source=source, source_key=item.key, course_id=course.id)
            session.add(row)
            known[item.key] = row
        row.assignment_id = assignments.get(item.assignment_key) if item.assignment_key else None
        row.item_type = item.item_type
        row.module = item.module
        row.name = item.name
        row.grade = item.grade
        row.grade_range = item.grade_range
        row.percentage = item.percentage
        row.weight = item.weight
        row.feedback = item.feedback
        row.graded_at = datetime.fromtimestamp(item.graded_timestamp, UTC) if item.graded_timestamp else None
        row.position = item.position
        row.checked_at = utc_now()
        row.removed_upstream = False
    for key, row in known.items():
        if key not in seen:
            row.removed_upstream = True
