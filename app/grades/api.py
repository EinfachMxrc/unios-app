# SPDX-License-Identifier: AGPL-3.0-or-later

"""Private grade dashboard; manual records stay distinct from future PRIMUSS data."""

from collections.abc import Callable
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal, cast
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select, update

from app.db.models import (
    AcademicModule,
    AcademicModuleRevision,
    Course,
    Exam,
    GradeComponent,
    Semester,
    utc_now,
)
from app.grades.calculation import calculate, decimal_text, hundredths, part_shares
from app.grades.component_repository import ComponentRepository
from app.grades.component_service import (
    ComponentConflict,
    ComponentMissing,
    ComponentService,
)
from app.grades.history import module_snapshot
from app.host.lease import HostCoordinator
from app.timeutil import as_utc

ModuleStatus = Literal["open", "passed", "failed"]


class ModuleInput(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    semester_id: int | None = Field(default=None, gt=0)
    course_id: int | None = Field(default=None, gt=0)
    ects: Decimal = Field(gt=0, le=120, max_digits=5, decimal_places=2)
    grade: Decimal | None = Field(default=None, ge=0, le=100, max_digits=5, decimal_places=2)
    weight: Decimal | None = Field(default=None, gt=0, le=1000, max_digits=6, decimal_places=2)
    attempt: int | None = Field(default=None, ge=1, le=20)
    status: ModuleStatus

    @model_validator(mode="after")
    def validate_status(self):
        self.title = self.title.strip()
        if not self.title:
            raise ValueError("Modulname fehlt")
        if self.status == "open" and self.grade is not None:
            raise ValueError("Offene Module haben keine tatsächliche Note")
        return self


class ModuleUpdate(ModuleInput):
    expected_revision: int = Field(ge=1)


class ArchiveInput(BaseModel):
    expected_revision: int = Field(ge=1)


class CourseLinkInput(BaseModel):
    course_id: int | None = Field(default=None, gt=0)
    expected_revision: int = Field(ge=1)


class ComponentInput(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    weight: Decimal | None = Field(default=None, gt=0, le=100, max_digits=5, decimal_places=2)
    grade: Decimal | None = Field(default=None, ge=0, le=100, max_digits=5, decimal_places=2)
    exam_id: int | None = Field(default=None, gt=0)


class ComponentChange(BaseModel):
    expected_revision: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=300)
    weight: Decimal | None = Field(default=None, gt=0, le=100, max_digits=5, decimal_places=2)
    grade: Decimal | None = Field(default=None, ge=0, le=100, max_digits=5, decimal_places=2)
    exam_id: int | None = Field(default=None, gt=0)


class ScenarioInput(BaseModel):
    grades: dict[int, Decimal] = Field(default_factory=dict, max_length=100)


class GradeComponentView(BaseModel):
    id: int
    title: str
    weight: str | None
    grade: str | None
    share: str
    """Percent of the module this part counts for, after filling in open weights."""
    exam_id: int | None
    exam_title: str | None
    exam_at: datetime | None
    revision: int


class GradeModuleView(BaseModel):
    id: int
    source: str
    title: str
    semester_id: int | None
    semester_name: str | None
    course_id: int | None
    course_name: str | None
    ects: str
    grade: str | None
    weight: str | None
    attempt: int | None
    status: ModuleStatus
    revision: int
    archived_at: datetime | None
    updated_at: datetime
    components: list[GradeComponentView]
    interim_grade: str | None
    """Weighted mean of the graded parts; not the official module grade."""
    graded_share: str
    entered_weight: str | None


class EctsView(BaseModel):
    planned_ects: str
    earned_ects: str
    hypothetical_ects: str


class SemesterEctsView(EctsView):
    semester_id: int | None
    semester_name: str | None = None
    average: str | None
    average_basis: Literal["no_grades", "ects", "entered_weight"]
    module_count: int
    graded_count: int
    is_current: bool = False
    starts_at: datetime | None = None


class GradeDashboard(BaseModel):
    modules: list[GradeModuleView]
    semesters: list[SemesterEctsView]
    overall: EctsView
    average: str | None
    average_basis: Literal["no_grades", "ects", "entered_weight"]
    weighting_complete: bool
    scenario_average: str | None
    scenario_basis: Literal["no_grades", "ects", "entered_weight"] | None
    scenario_weighting_complete: bool | None


def _percent(value: Decimal) -> str:
    return f"{(value * 100).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}"


class _Lookup:
    """Names and graded parts needed to show modules, loaded once per request."""

    def __init__(self, session):
        self.semesters = {item.id: item for item in session.scalars(select(Semester))}
        self.courses = {item.id: item.display_name or item.name for item in session.scalars(select(Course))}
        self.exams = {item.id: item for item in session.scalars(select(Exam))}
        self.parts: dict[int, list[GradeComponent]] = {}
        for part in session.scalars(select(GradeComponent).where(GradeComponent.archived_at.is_(None))
                                    .order_by(GradeComponent.id)):
            self.parts.setdefault(part.module_id, []).append(part)

    def semester_name(self, semester_id: int | None) -> str | None:
        semester = None if semester_id is None else self.semesters.get(semester_id)
        return None if semester is None else semester.name

    def component(self, part: GradeComponent, share: Decimal) -> GradeComponentView:
        exam = None if part.exam_id is None else self.exams.get(part.exam_id)
        return GradeComponentView(
            id=part.id, title=part.title,
            weight=None if part.weight_hundredths is None else decimal_text(part.weight_hundredths),
            grade=None if part.grade_hundredths is None else decimal_text(part.grade_hundredths),
            share=_percent(share), exam_id=None if exam is None else exam.id,
            exam_title=None if exam is None else exam.title,
            exam_at=None if exam is None or exam.exam_at is None else as_utc(exam.exam_at),
            revision=part.revision)


def _view(item: AcademicModule, lookup: _Lookup) -> GradeModuleView:
    parts = lookup.parts.get(item.id, [])
    shares, interim, graded_share = part_shares(
        [(part.weight_hundredths, part.grade_hundredths) for part in parts])
    entered = [part.weight_hundredths for part in parts if part.weight_hundredths is not None]
    return GradeModuleView(
        id=item.id, source=item.source, title=item.title, semester_id=item.semester_id,
        semester_name=lookup.semester_name(item.semester_id), course_id=item.course_id,
        course_name=None if item.course_id is None else lookup.courses.get(item.course_id),
        ects=decimal_text(item.ects_hundredths),
        grade=decimal_text(item.grade_hundredths) if item.grade_hundredths is not None else None,
        weight=decimal_text(item.weight_hundredths) if item.weight_hundredths is not None else None,
        attempt=item.attempt, status=cast(ModuleStatus, item.status), revision=item.revision,
        archived_at=item.archived_at, updated_at=item.updated_at,
        components=[lookup.component(part, share) for part, share in zip(parts, shares, strict=True)],
        interim_grade=interim, graded_share=_percent(graded_share),
        entered_weight=decimal_text(sum(entered)) if entered else None,
    )


def _semester_rows(summary: dict, lookup: _Lookup) -> list[SemesterEctsView]:
    rows = {row["semester_id"]: row for row in summary["semesters"]}
    # The running semester gets its band even before the first module is entered.
    for semester in lookup.semesters.values():
        if semester.is_current and semester.id not in rows:
            rows[semester.id] = {"semester_id": semester.id, "planned_ects": "0.00", "earned_ects": "0.00",
                                 "hypothetical_ects": "0.00", "average": None, "average_basis": "no_grades",
                                 "module_count": 0, "graded_count": 0}
    views = []
    for semester_id, row in rows.items():
        semester = None if semester_id is None else lookup.semesters.get(semester_id)
        views.append(SemesterEctsView(
            **row, semester_name=lookup.semester_name(semester_id),
            is_current=bool(semester and semester.is_current),
            starts_at=None if semester is None or semester.starts_at is None else as_utc(semester.starts_at)))

    def newest_first(view: SemesterEctsView) -> tuple:
        # Without a start date the id order is the best guess; "no semester" comes last.
        return (view.semester_id is not None, view.is_current,
                view.starts_at.timestamp() if view.starts_at else 0.0, view.semester_id or 0)

    return sorted(views, key=newest_first, reverse=True)


def _dashboard(session, hypothetical: dict[int, Decimal] | None = None,
               include_archived: bool = False) -> GradeDashboard:
    modules = session.scalars(select(AcademicModule)
                              .order_by(AcademicModule.title, AcademicModule.id)).all()
    active = [item for item in modules if item.archived_at is None]
    lookup = _Lookup(session)
    summary = calculate(active, hypothetical)
    return GradeDashboard(
        modules=[_view(item, lookup) for item in modules if include_archived or item.archived_at is None],
        semesters=_semester_rows(summary, lookup),
        overall=EctsView(**summary["overall"]),
        average=summary["average"], average_basis=summary["average_basis"],
        weighting_complete=summary["weighting_complete"],
        scenario_average=summary["scenario_average"], scenario_basis=summary["scenario_basis"],
        scenario_weighting_complete=summary["scenario_weighting_complete"],
    )


def _validate_semester(session, semester_id: int | None) -> None:
    if semester_id is not None and session.get(Semester, semester_id) is None:
        raise HTTPException(422, "Semester nicht gefunden")


def _validate_course(session, course_id: int | None) -> None:
    if course_id is not None and session.get(Course, course_id) is None:
        raise HTTPException(422, "Kurs nicht gefunden")


def _values(payload: ModuleInput) -> dict:
    return {"title": payload.title, "semester_id": payload.semester_id, "course_id": payload.course_id,
            "ects_hundredths": hundredths(payload.ects),
            "grade_hundredths": hundredths(payload.grade) if payload.grade is not None else None,
            "weight_hundredths": hundredths(payload.weight) if payload.weight is not None else None,
            "attempt": payload.attempt, "status": payload.status}


def grade_router(factory, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/grades", tags=["grades"])

    @router.get("", response_model=GradeDashboard)
    def dashboard(include_archived: bool = False):
        with factory() as session:
            return _dashboard(session, include_archived=include_archived)

    @router.post("/scenario", response_model=GradeDashboard)
    def scenario(payload: ScenarioInput):
        with factory() as session:
            modules = session.scalars(select(AcademicModule).where(AcademicModule.archived_at.is_(None))).all()
            open_ids = {item.id for item in modules if item.status == "open"}
            if any(module_id not in open_ids or not grade.is_finite() or grade < 0 or grade > 100
                   or grade * 100 != (grade * 100).to_integral_value()
                   for module_id, grade in payload.grades.items()):
                raise HTTPException(422, "Hypothetische Noten nur für offene Module mit zwei Dezimalstellen")
            return _dashboard(session, payload.grades)

    @router.post("", response_model=GradeModuleView, status_code=201)
    def create_module(payload: ModuleInput):
        coordinator.assert_writer()
        with factory() as session:
            _validate_semester(session, payload.semester_id)
            _validate_course(session, payload.course_id)
            item = AcademicModule(source="manual", source_key=uuid4().hex, revision=1,
                                  created_at=utc_now(), updated_at=utc_now(), **_values(payload))
            session.add(item)
            session.flush()
            session.add(AcademicModuleRevision(module_id=item.id, revision=1, snapshot=module_snapshot(item)))
            session.commit()
            return _view(item, _Lookup(session))

    @router.put("/{module_id}", response_model=GradeModuleView)
    def change_module(module_id: int, payload: ModuleUpdate):
        coordinator.assert_writer()
        with factory() as session:
            item = session.get(AcademicModule, module_id)
            if item is None or item.archived_at is not None:
                raise HTTPException(404, "Modul nicht gefunden")
            if item.source != "manual":
                raise HTTPException(403, "Portalnoten können hier nicht geändert werden")
            _validate_semester(session, payload.semester_id)
            _validate_course(session, payload.course_id)
            result = session.execute(update(AcademicModule)
                                     .where(AcademicModule.id == module_id,
                                            AcademicModule.revision == payload.expected_revision)
                                     .values(**_values(payload), revision=item.revision + 1,
                                             updated_at=utc_now()))
            if result.rowcount != 1:
                session.rollback()
                raise HTTPException(409, "Modul wurde zwischenzeitlich geändert")
            session.flush()
            session.refresh(item)
            session.add(AcademicModuleRevision(module_id=item.id, revision=item.revision,
                                               snapshot=module_snapshot(item)))
            session.commit()
            return _view(item, _Lookup(session))

    @router.post("/{module_id}/archive", response_model=GradeModuleView)
    def archive_module(module_id: int, payload: ArchiveInput):
        coordinator.assert_writer()
        with factory() as session:
            item = session.get(AcademicModule, module_id)
            if item is None or item.archived_at is not None:
                raise HTTPException(404, "Modul nicht gefunden")
            if item.source != "manual":
                raise HTTPException(403, "Portalnoten können hier nicht geändert werden")
            result = session.execute(update(AcademicModule)
                                     .where(AcademicModule.id == module_id,
                                            AcademicModule.revision == payload.expected_revision)
                                     .values(archived_at=utc_now(), revision=item.revision + 1,
                                             updated_at=utc_now()))
            if result.rowcount != 1:
                session.rollback()
                raise HTTPException(409, "Modul wurde zwischenzeitlich geändert")
            session.flush()
            session.refresh(item)
            session.add(AcademicModuleRevision(module_id=item.id, revision=item.revision,
                                               snapshot=module_snapshot(item)))
            session.commit()
            return _view(item, _Lookup(session))

    @router.post("/{module_id}/restore", response_model=GradeModuleView)
    def restore_module(module_id: int, payload: ArchiveInput):
        coordinator.assert_writer()
        with factory() as session:
            item = session.get(AcademicModule, module_id)
            if item is None or item.archived_at is None:
                raise HTTPException(404, "Archiviertes Modul nicht gefunden")
            if item.source != "manual":
                raise HTTPException(403, "Portalnoten können hier nicht geändert werden")
            result = session.execute(update(AcademicModule)
                                     .where(AcademicModule.id == module_id,
                                            AcademicModule.revision == payload.expected_revision)
                                     .values(archived_at=None, revision=item.revision + 1,
                                             updated_at=utc_now()))
            if result.rowcount != 1:
                session.rollback()
                raise HTTPException(409, "Modul wurde zwischenzeitlich geändert")
            session.flush()
            session.refresh(item)
            session.add(AcademicModuleRevision(module_id=item.id, revision=item.revision,
                                               snapshot=module_snapshot(item)))
            session.commit()
            return _view(item, _Lookup(session))

    @router.post("/{module_id}/course", response_model=GradeModuleView)
    def link_course(module_id: int, payload: CourseLinkInput):
        """The course is the student's own link, so portal modules accept it too."""
        coordinator.assert_writer()
        with factory() as session:
            item = session.get(AcademicModule, module_id)
            if item is None or item.archived_at is not None:
                raise HTTPException(404, "Modul nicht gefunden")
            _validate_course(session, payload.course_id)
            result = session.execute(update(AcademicModule)
                                     .where(AcademicModule.id == module_id,
                                            AcademicModule.revision == payload.expected_revision)
                                     .values(course_id=payload.course_id, revision=item.revision + 1,
                                             updated_at=utc_now()))
            if result.rowcount != 1:
                session.rollback()
                raise HTTPException(409, "Modul wurde zwischenzeitlich geändert")
            session.flush()
            session.refresh(item)
            session.add(AcademicModuleRevision(module_id=item.id, revision=item.revision,
                                               snapshot=module_snapshot(item)))
            session.commit()
            return _view(item, _Lookup(session))

    components = ComponentService(ComponentRepository(factory))

    def part(action: Callable[[], int]) -> GradeModuleView:
        coordinator.assert_writer()
        try:
            module_id = action()
        except ComponentMissing as exc:
            raise HTTPException(404, str(exc)) from None
        except ComponentConflict as exc:
            raise HTTPException(409, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        with factory() as session:
            item = session.get(AcademicModule, module_id)
            assert item is not None
            return _view(item, _Lookup(session))

    @router.post("/{module_id}/components", response_model=GradeModuleView, status_code=201)
    def create_component(module_id: int, payload: ComponentInput):
        return part(lambda: components.create(module_id, payload.title, payload.weight, payload.grade,
                                              payload.exam_id))

    @router.patch("/components/{component_id}", response_model=GradeModuleView)
    def change_component(component_id: int, payload: ComponentChange):
        changes = payload.model_dump(exclude_unset=True, exclude={"expected_revision"})
        return part(lambda: components.change(component_id, payload.expected_revision, changes))

    @router.post("/components/{component_id}/archive", response_model=GradeModuleView)
    def archive_component(component_id: int, payload: ArchiveInput):
        return part(lambda: components.set_archived(component_id, payload.expected_revision, True))

    @router.post("/components/{component_id}/restore", response_model=GradeModuleView)
    def restore_component(component_id: int, payload: ArchiveInput):
        return part(lambda: components.set_archived(component_id, payload.expected_revision, False))

    return router
