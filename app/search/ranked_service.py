# SPDX-License-Identifier: AGPL-3.0-or-later

"""One ranked hit list over every kind of entry, within a time budget.

All titles are read first because they are cheap and rank highest; full text
follows. When the budget runs out, the answer holds what was found so far and
names the kinds that were not (completely) searched.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime

from app.extract.search import PREFIX_MIN_LENGTH, query_terms, search_expression
from app.search.ranked_repository import (
    BudgetExceeded,
    Candidate,
    Filters,
    RankedSearchRepository,
    Terms,
)
from app.search.ranking import score

TIME_BUDGET_SECONDS = 0.6
TITLE_LIMIT = 50
TEXT_LIMIT = 30

GROUPS: dict[str, tuple[str, ...]] = {
    "notes": ("note", "course_note", "jot"),
    "material": ("document", "annotation", "clip"),
    "tasks": ("task", "assignment"),
    "dates": ("event", "deadline", "exam"),
    "cards": ("card",),
    "courses": ("course",),
    "other": ("announcement", "project", "exercise", "coding_task", "assessment_task", "mail"),
}
GROUP_OF = {kind: group for group, kinds in GROUPS.items() for kind in kinds}
# Calendar entries come last: their visibility rules run outside SQLite and cannot be interrupted.
TITLE_ORDER = ("course", "note", "document", "task", "assignment", "deadline", "exam", "card", "clip",
               "project", "jot", "exercise", "coding_task", "assessment_task", "announcement", "mail", "event")
# Indexed full text first, plain scans afterwards.
TEXT_ORDER = ("note", "document", "annotation", "jot", "course_note", "clip", "task", "assignment",
              "project", "card", "exercise", "coding_task", "announcement", "mail")


@dataclass(frozen=True)
class RankedRequest:
    query: str = ""
    group: str | None = None
    filters: Filters = field(default_factory=Filters)
    titles_only: bool = False
    exclude: frozenset[str] = frozenset()
    limit: int = 50


@dataclass(frozen=True)
class RankedResult:
    hits: list[Candidate]
    counts: dict[str, int]
    capped: list[str]
    partial: bool
    skipped: list[str]
    took_ms: int


class RankedSearchService:
    def __init__(self, repository: RankedSearchRepository, budget: float = TIME_BUDGET_SECONDS,
                 clock: Callable[[], float] = time.monotonic):
        self.repository = repository
        self.budget = budget
        self.clock = clock

    def search(self, request: RankedRequest) -> RankedResult:
        started = self.clock()
        words, all_required = query_terms(request.query)
        terms = Terms(tuple(words), all_required, search_expression(request.query, prefix=True, every_word=True))
        # Without words only a filter gives the list a meaning; recents are the client's job.
        if not words and (request.query.strip() or request.filters == Filters()):
            return RankedResult([], {}, [], False, [], 0)
        found: dict[tuple[str, str], Candidate] = {}
        capped: set[str] = set()
        skipped: list[str] = []
        deadline = started + self.budget

        def expired() -> bool:
            return self.clock() >= deadline

        steps = [(kind, False) for kind in TITLE_ORDER]
        if not request.titles_only and any(len(word) >= PREFIX_MIN_LENGTH for word in words):
            steps += [(kind, True) for kind in TEXT_ORDER]
        with self.repository.reader(expired) as reader:
            for kind, in_text in steps:
                if kind in request.exclude:
                    continue
                limit = TEXT_LIMIT if in_text else TITLE_LIMIT
                try:
                    if expired():
                        raise BudgetExceeded
                    rows = (reader.bodies if in_text else reader.titles)(kind, terms, request.filters, limit)
                except BudgetExceeded:
                    if kind not in skipped:
                        skipped.append(kind)
                    continue
                if len(rows) >= limit:
                    capped.add(GROUP_OF[kind])
                for row in rows:
                    _merge(found, row)

        counts = dict.fromkeys(GROUPS, 0)
        for candidate in found.values():
            counts[GROUP_OF[candidate.kind]] += 1
        now = datetime.now(UTC)
        chosen = [item for item in found.values()
                  if request.group is None or GROUP_OF[item.kind] == request.group]
        chosen.sort(key=lambda item: (-score(item, request.query, terms.words, now),
                                      -(item.when.timestamp() if item.when else 0), item.title.casefold(),
                                      item.kind, item.key))
        return RankedResult(chosen[:request.limit], counts, sorted(capped), bool(skipped), skipped,
                            round((self.clock() - started) * 1000))


def _merge(found: dict[tuple[str, str], Candidate], row: Candidate) -> None:
    identity = (row.kind, row.key)
    known = found.get(identity)
    if known is None:
        found[identity] = row
    elif row.body_position is not None:
        # The text match adds the passage and, for documents, the page it is on.
        found[identity] = replace(known, excerpt=row.excerpt, body_position=row.body_position,
                                  page=row.page, href=row.href)
