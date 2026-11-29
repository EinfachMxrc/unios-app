# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read and write the graded parts of a module. Business rules live in the service."""

from sqlalchemy import select, update

from app.db.models import AcademicModule, Exam, GradeComponent


class ComponentRepository:
    def __init__(self, factory):
        self.factory = factory

    def module(self, module_id: int) -> AcademicModule | None:
        with self.factory() as session:
            return session.get(AcademicModule, module_id)

    def find(self, component_id: int) -> GradeComponent | None:
        with self.factory() as session:
            return session.get(GradeComponent, component_id)

    def exam_exists(self, exam_id: int) -> bool:
        with self.factory() as session:
            return session.scalar(select(Exam.id).where(Exam.id == exam_id)) is not None

    def exam_in_use(self, exam_id: int, except_component: int | None = None) -> bool:
        statement = (select(GradeComponent.id)
                     .join(AcademicModule, AcademicModule.id == GradeComponent.module_id)
                     .where(GradeComponent.exam_id == exam_id, GradeComponent.archived_at.is_(None),
                            AcademicModule.archived_at.is_(None)))
        if except_component is not None:
            statement = statement.where(GradeComponent.id != except_component)
        with self.factory() as session:
            return session.scalar(statement.limit(1)) is not None

    def count_active(self, module_id: int) -> int:
        with self.factory() as session:
            return len(session.scalars(select(GradeComponent.id).where(
                GradeComponent.module_id == module_id, GradeComponent.archived_at.is_(None))).all())

    def add(self, component: GradeComponent) -> int:
        with self.factory() as session:
            session.add(component)
            session.commit()
            return component.id

    def update(self, component_id: int, expected_revision: int, values: dict) -> bool:
        """Compare-and-swap on the revision; False means someone else saved first."""
        with self.factory() as session:
            changed = session.scalar(update(GradeComponent)
                                     .where(GradeComponent.id == component_id,
                                            GradeComponent.revision == expected_revision)
                                     .values(**values, revision=expected_revision + 1)
                                     .returning(GradeComponent.id))
            session.commit()
            return changed is not None
