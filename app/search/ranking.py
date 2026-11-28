# SPDX-License-Identifier: AGPL-3.0-or-later

"""One comparable score for entries of every kind; higher is better.

How well the title matches decides first. Text matches follow in the order of
their full-text ranking. Kind, freshness and state only settle close calls.
"""

import re
from datetime import datetime

from app.search.folding import fold, variants
from app.search.ranked_repository import Candidate

EXACT_TITLE = 1000.0
TITLE_START = 800.0
WORD_STARTS = 650.0
TITLE_CONTAINS = 500.0
PARTIAL_TITLE = 300.0
TEXT_MATCH = 200.0
WEAKEST_MATCH = 100.0
TEXT_RANK_BONUS = 60.0
RECENT_BONUS = 60.0
RECENT_DAYS = 120
UPCOMING_BONUS = 70.0
UPCOMING_DAYS = 60
JUST_PASSED_BONUS = 20.0
JUST_PASSED_DAYS = 14
DONE_PENALTY = 90.0
REMOVED_PENALTY = 60.0
OTHER_GROUP_PENALTY = 40.0
INACTIVE_COURSE_PENALTY = 80.0

KIND_WEIGHT = {
    "course": 50, "note": 40, "task": 35, "assignment": 35, "document": 30, "exam": 30, "deadline": 25,
    "project": 25, "annotation": 20, "course_note": 20, "event": 15, "card": 10, "jot": 10, "clip": 10,
    "coding_task": 8, "assessment_task": 8, "exercise": 8, "announcement": 5, "mail": 0,
}
# These entries carry a borrowed name (the course or the file), not a title of their own.
UNTITLED_KINDS = {"annotation", "course_note"}


def _title_match(name: str, phrases: set[str], words: list[str]) -> float:
    best = 0.0
    for spelled in variants(name):
        if spelled in phrases:
            return EXACT_TITLE
        if any(spelled.startswith(phrase) for phrase in phrases):
            best = max(best, TITLE_START)
            continue
        parts = re.findall(r"[^\W_]+", spelled)
        contained = sum(word in spelled for word in words)
        if all(any(part.startswith(word) for part in parts) for word in words):
            best = max(best, WORD_STARTS)
        elif contained == len(words):
            best = max(best, TITLE_CONTAINS)
        else:
            best = max(best, PARTIAL_TITLE * contained / len(words))
    return best


def _match(candidate: Candidate, query: str, words: tuple[str, ...]) -> float:
    folded = [fold(word) for word in words]
    phrases = {phrase for phrase in (fold(query.strip()), " ".join(folded)) if phrase}
    title = 0.0
    if candidate.kind not in UNTITLED_KINDS:
        title = max(_title_match(name, phrases, folded) for name in (candidate.title, *candidate.aliases))
    if candidate.body_position is None:
        return max(title, WEAKEST_MATCH)
    return max(title, TEXT_MATCH) + TEXT_RANK_BONUS / (1 + candidate.body_position)


def _freshness(candidate: Candidate, now: datetime) -> float:
    if candidate.when is None:
        return 0.0
    days = (candidate.when - now).total_seconds() / 86_400
    if candidate.when_role == "updated":
        age = -days
        return RECENT_BONUS * (1 - age / RECENT_DAYS) if 0 <= age < RECENT_DAYS else 0.0
    if 0 <= days < UPCOMING_DAYS:
        return UPCOMING_BONUS * (1 - days / UPCOMING_DAYS)
    return JUST_PASSED_BONUS if -JUST_PASSED_DAYS <= days < 0 else 0.0


def score(candidate: Candidate, query: str, words: tuple[str, ...], now: datetime) -> float:
    total = KIND_WEIGHT[candidate.kind] + _freshness(candidate, now)
    if words:
        total += _match(candidate, query, words)
    for applies, penalty in ((candidate.done, DONE_PENALTY), (candidate.removed, REMOVED_PENALTY),
                             (candidate.other_group, OTHER_GROUP_PENALTY),
                             (candidate.inactive_course, INACTIVE_COURSE_PENALTY)):
        if applies:
            total -= penalty
    return total
