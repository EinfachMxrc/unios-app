# SPDX-License-Identifier: AGPL-3.0-or-later
"""One snapshot of everything the course list and a course page show.

Every method loads sets of courses at once: the number of queries does not grow
with the number of courses or tasks.
"""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.calendar.dedupe import visible_events
from app.config import Settings
from app.courses.classification import teaching_courses
from app.db.models import (
    Announcement,
    Assignment,
    AssignmentAttachment,
    AssignmentProgress,
    AssignmentSubmission,
    CalendarEvent,
    Course,
    CourseGradeItem,
    Exam,
    Grade,
    ObjectMetadata,
    Resource,
    ResourceVersion,
    Semester,
)

MAX_ANNOUNCEMENTS = 200


class CourseOverviewRepository:
    def __init__(self, factory, settings: Settings):
        self.factory = factory
        self.settings = settings

    @contextmanager
    def snapshot(self) -> Iterator[Session]:
        with self.factory() as session:
            yield session

    @staticmethod
    def courses(session: Session) -> list[Course]:
        return list(session.scalars(select(Course).where(teaching_courses()).order_by(Course.name, Course.id)))

    @staticmethod
    def course(session: Session, course_id: int) -> Course | None:
        return session.scalar(select(Course).where(Course.id == course_id, teaching_courses()))

    @staticmethod
    def semesters(session: Session) -> list[Semester]:
        return list(session.scalars(select(Semester).order_by(Semester.id.desc())))

    def events(self, session: Session) -> list[CalendarEvent]:
        return visible_events(session, self.settings)

    @staticmethod
    def exams(session: Session) -> list[Exam]:
        return list(session.scalars(select(Exam).order_by(Exam.exam_at, Exam.id)))

    @staticmethod
    def assignments(session: Session, course_ids: list[int]) -> list[Assignment]:
        return list(session.scalars(select(Assignment).where(Assignment.course_id.in_(course_ids))
                                    .order_by(Assignment.due_at.is_(None), Assignment.due_at, Assignment.id)))

    @staticmethod
    def submissions(session: Session, course_ids: list[int]) -> dict[int, AssignmentSubmission]:
        rows = session.scalars(select(AssignmentSubmission).join(
            Assignment, Assignment.id == AssignmentSubmission.assignment_id
        ).where(Assignment.course_id.in_(course_ids)))
        return {row.assignment_id: row for row in rows}

    @staticmethod
    def progress_choices(session: Session, assignment_ids: list[int]) -> dict[int, AssignmentProgress]:
        rows = session.scalars(select(AssignmentProgress).where(
            AssignmentProgress.assignment_id.in_(assignment_ids)))
        return {row.assignment_id: row for row in rows}

    @staticmethod
    def workflow(session: Session, assignment_ids: list[int]) -> dict[int, str]:
        rows = session.execute(select(ObjectMetadata.object_id, ObjectMetadata.workflow_status).where(
            ObjectMetadata.object_type == "assignment",
            ObjectMetadata.object_id.in_([str(item) for item in assignment_ids]),
            ObjectMetadata.workflow_status.is_not(None)))
        return {int(object_id): str(status) for object_id, status in rows}

    @staticmethod
    def attachments(session: Session, course_id: int):
        """(link, resource, newest version or None) for every task file of the course."""
        newer = aliased(ResourceVersion)
        newest = select(func.max(newer.version)).where(newer.resource_id == Resource.id).scalar_subquery()
        return session.execute(
            select(AssignmentAttachment, Resource, ResourceVersion)
            .join(Resource, Resource.id == AssignmentAttachment.resource_id)
            .outerjoin(ResourceVersion, (ResourceVersion.resource_id == Resource.id)
                       & (ResourceVersion.version == newest))
            .where(Resource.course_id == course_id, Resource.group_category != "other_group")
            .order_by(Resource.name, Resource.id)).all()

    @staticmethod
    def grade_items(session: Session, course_id: int) -> list[CourseGradeItem]:
        return list(session.scalars(select(CourseGradeItem).where(
            CourseGradeItem.course_id == course_id, CourseGradeItem.removed_upstream.is_(False)
        ).order_by(CourseGradeItem.position, CourseGradeItem.id)))

    @staticmethod
    def exam_grades(session: Session, exam_ids: list[int]) -> list[tuple[Exam, Grade]]:
        rows = session.execute(select(Exam, Grade).join(Grade, Grade.exam_id == Exam.id)
                               .where(Exam.id.in_(exam_ids)).order_by(Grade.checked_at, Grade.id))
        # The newest reading of each exam wins.
        newest = {exam.id: (exam, grade) for exam, grade in rows}
        return list(newest.values())

    @staticmethod
    def announcements(session: Session, course_id: int) -> list[Announcement]:
        return list(session.scalars(select(Announcement).where(Announcement.course_id == course_id)
                                    .order_by(Announcement.created_at.desc(), Announcement.id.desc())
                                    .limit(MAX_ANNOUNCEMENTS)))
