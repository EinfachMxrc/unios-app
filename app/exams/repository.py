# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read and write exams, their decks and study blocks. Business rules live in the service."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import delete, select, update

from app.db.models import (
    AcademicModule,
    Course,
    Exam,
    ExamDeck,
    ExamRegistration,
    GradeComponent,
    LearningTopic,
    StudyBlockSuggestion,
)
from app.db.trash import INCLUDE_TRASHED


@dataclass(frozen=True)
class ExamRows:
    exams: list[tuple[Exam, Course | None]]
    registrations: dict[int, ExamRegistration]
    decks: dict[int, list[ExamDeck]]
    blocks: dict[int, list[tuple[StudyBlockSuggestion, str]]]
    grades: dict[int, tuple[int, int | None]]
    """exam id -> (module id, grade in hundredths) of the linked grade component."""


class ExamRepository:
    def __init__(self, factory):
        self.factory = factory

    def rows(self, include_archived: bool = False, exam_id: int | None = None) -> ExamRows:
        statement = (select(Exam, Course).outerjoin(Course, Course.id == Exam.course_id)
                     .order_by(Exam.exam_at.is_(None), Exam.exam_at, Exam.id))
        if exam_id is not None:
            statement = statement.where(Exam.id == exam_id)
        if include_archived:
            statement = statement.execution_options(**INCLUDE_TRASHED)
        with self.factory() as session:
            exams = [(row[0], row[1]) for row in session.execute(statement).all()]
            ids = [exam.id for exam, _ in exams]
            registrations: dict[int, ExamRegistration] = {}
            for registration in session.scalars(select(ExamRegistration)
                                                .where(ExamRegistration.exam_id.in_(ids))
                                                .order_by(ExamRegistration.checked_at, ExamRegistration.id)):
                registrations[registration.exam_id] = registration
            decks: dict[int, list[ExamDeck]] = {}
            for deck in session.scalars(select(ExamDeck).where(ExamDeck.exam_id.in_(ids))
                                        .order_by(ExamDeck.name)):
                decks.setdefault(deck.exam_id, []).append(deck)
            blocks: dict[int, list[tuple[StudyBlockSuggestion, str]]] = {}
            for block, topic in session.execute(
                    select(StudyBlockSuggestion, LearningTopic.name)
                    .join(LearningTopic, LearningTopic.id == StudyBlockSuggestion.topic_id)
                    .where(StudyBlockSuggestion.exam_id.in_(ids), StudyBlockSuggestion.status != "rejected")
                    .order_by(StudyBlockSuggestion.starts_at, StudyBlockSuggestion.id)).all():
                blocks.setdefault(block.exam_id, []).append((block, topic))
            grades: dict[int, tuple[int, int | None]] = {}
            for component in session.scalars(
                    select(GradeComponent)
                    .join(AcademicModule, AcademicModule.id == GradeComponent.module_id)
                    .where(GradeComponent.exam_id.in_(ids), GradeComponent.archived_at.is_(None),
                           AcademicModule.archived_at.is_(None))
                    .order_by(GradeComponent.id)):
                assert component.exam_id is not None
                grades[component.exam_id] = (component.module_id, component.grade_hundredths)
            return ExamRows(exams, registrations, decks, blocks, grades)

    def find(self, exam_id: int) -> Exam | None:
        """Also finds an archived exam, so that it can be restored."""
        with self.factory() as session:
            return session.scalar(select(Exam).where(Exam.id == exam_id).execution_options(**INCLUDE_TRASHED))

    def find_by_key(self, source_key: str) -> Exam | None:
        with self.factory() as session:
            return session.scalar(select(Exam).where(Exam.source_key == source_key)
                                  .execution_options(**INCLUDE_TRASHED))

    def course_exists(self, course_id: int) -> bool:
        with self.factory() as session:
            return session.get(Course, course_id) is not None

    def add(self, exam: Exam) -> int:
        with self.factory() as session:
            session.add(exam)
            session.commit()
            return exam.id

    def update(self, exam_id: int, expected_revision: int, values: dict) -> bool:
        """Compare-and-swap on the revision; False means someone else saved first."""
        with self.factory() as session:
            changed = session.scalar(update(Exam)
                                     .where(Exam.id == exam_id, Exam.revision == expected_revision)
                                     .values(**values, revision=expected_revision + 1)
                                     .returning(Exam.id)
                                     .execution_options(**INCLUDE_TRASHED))
            if changed is not None and "status" in values and values["status"] == "done":
                # Open suggestions for a finished exam would only be noise.
                session.execute(delete(StudyBlockSuggestion).where(
                    StudyBlockSuggestion.exam_id == exam_id, StudyBlockSuggestion.status == "proposed"))
            session.commit()
            return changed is not None

    def replace_decks(self, exam_id: int, expected_revision: int, decks: list[tuple[int, str]]) -> bool:
        with self.factory() as session:
            changed = session.scalar(update(Exam)
                                     .where(Exam.id == exam_id, Exam.revision == expected_revision,
                                            Exam.archived_at.is_(None))
                                     .values(revision=expected_revision + 1)
                                     .returning(Exam.id))
            if changed is None:
                session.rollback()
                return False
            session.execute(delete(ExamDeck).where(ExamDeck.exam_id == exam_id))
            session.add_all(ExamDeck(exam_id=exam_id, deck_id=deck_id, name=name) for deck_id, name in decks)
            session.commit()
            return True

    def topic_course(self, topic_id: int) -> int | None:
        with self.factory() as session:
            topic = session.get(LearningTopic, topic_id)
            return None if topic is None else topic.course_id

    def block_for_topic(self, exam_id: int, topic_id: int) -> StudyBlockSuggestion | None:
        with self.factory() as session:
            return session.scalar(select(StudyBlockSuggestion).where(
                StudyBlockSuggestion.exam_id == exam_id, StudyBlockSuggestion.topic_id == topic_id))

    def save_block(self, exam_id: int, topic_id: int, starts_at: datetime, duration_minutes: int,
                   created_at: datetime) -> None:
        """There is one block per exam and topic: planning it again replaces the earlier choice."""
        with self.factory() as session:
            block = session.scalar(select(StudyBlockSuggestion).where(
                StudyBlockSuggestion.exam_id == exam_id, StudyBlockSuggestion.topic_id == topic_id))
            if block is None:
                block = StudyBlockSuggestion(exam_id=exam_id, topic_id=topic_id, created_at=created_at)
                session.add(block)
            block.starts_at = starts_at
            block.duration_minutes = duration_minutes
            block.status = "accepted"
            session.commit()

    def remove_block(self, exam_id: int, block_id: int) -> bool:
        with self.factory() as session:
            block = session.get(StudyBlockSuggestion, block_id)
            if block is None or block.exam_id != exam_id or block.status == "rejected":
                return False
            # Kept as "rejected" so the planner does not propose the same block again.
            block.status = "rejected"
            session.commit()
            return True
