# SPDX-License-Identifier: AGPL-3.0-or-later

"""HTTP surface of the unified search."""

from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.search.ranked_repository import Candidate, Filters
from app.search.ranked_service import GROUP_OF, RankedRequest, RankedSearchService

SearchGroup = Literal["notes", "material", "tasks", "dates", "cards", "courses", "other"]
HitKind = Literal["course", "note", "course_note", "jot", "document", "annotation", "clip", "task",
                  "assignment", "event", "deadline", "exam", "card", "announcement", "project",
                  "exercise", "coding_task", "assessment_task", "mail"]


class RankedHitView(BaseModel):
    id: str
    kind: HitKind
    group: SearchGroup
    title: str
    href: str
    external: bool
    excerpt: str | None
    course_id: int | None
    course_name: str | None
    semester_name: str | None
    date: datetime | None
    date_role: Literal["updated", "due", "starts"] | None
    page: int | None
    version_id: int | None
    done: bool
    removed: bool


class RankedSearchView(BaseModel):
    hits: list[RankedHitView]
    counts: dict[str, int]
    # Groups with more matches than were counted.
    capped: list[str]
    # True when the time budget ran out; "skipped" names the kinds not fully searched.
    partial: bool
    skipped: list[str]
    took_ms: int


def _view(item: Candidate) -> RankedHitView:
    return RankedHitView.model_validate({
        "id": f"{item.kind}:{item.key}", "kind": item.kind, "group": GROUP_OF[item.kind], "title": item.title,
        "href": item.href, "external": item.external, "excerpt": item.excerpt, "course_id": item.course_id,
        "course_name": item.course_name, "semester_name": item.semester_name, "date": item.when,
        "date_role": item.when_role if item.when else None, "page": item.page, "version_id": item.version_id,
        "done": item.done, "removed": item.removed})


def ranked_search_router(service: RankedSearchService) -> APIRouter:
    router = APIRouter(prefix="/api/search")

    @router.get("/ranked", response_model=RankedSearchView)
    def ranked(q: Annotated[str, Query(max_length=400)] = "",
               group: SearchGroup | None = None,
               course_id: Annotated[int | None, Query(ge=1)] = None,
               semester_id: Annotated[int | None, Query(ge=1)] = None,
               label: Annotated[list[str] | None, Query(max_length=8)] = None,
               questions: bool = False,
               before: date | None = None,
               titles_only: bool = False,
               exclude: Annotated[list[HitKind] | None, Query()] = None,
               limit: Annotated[int, Query(ge=1, le=200)] = 50):
        filters = Filters(course_id, semester_id, tuple(label or ()), before, questions)
        result = service.search(RankedRequest(q, group, filters, titles_only, frozenset(exclude or ()), limit))
        return RankedSearchView(hits=[_view(item) for item in result.hits], counts=result.counts,
                                capped=result.capped, partial=result.partial, skipped=result.skipped,
                                took_ms=result.took_ms)

    return router
