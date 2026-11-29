# SPDX-License-Identifier: AGPL-3.0-or-later
"""Find the course an appointment or exam belongs to when its source did not say.

Timetables and exam portals name the subject but know no Moodle course. A title
counts only when it contains a whole course name and exactly one course fits
best; anything ambiguous stays unassigned.
"""

import re
from collections.abc import Iterable

from app.db.models import Course

MIN_NAME_LENGTH = 4
# "(WiSe 26/27)", "[Gruppe A]" and semester tails are Moodle decoration.
_BRACKETS = re.compile(r"\([^()]*\)|\[[^\[\]]*\]")
_SEMESTER = re.compile(r"\b(?:wise|sose|ws|ss|wintersemester|sommersemester)\s*\d{2,4}(?:\s*/\s*\d{2,4})?\b",
                       re.IGNORECASE)


def normalise(value: str) -> str:
    return " ".join(re.sub(r"[\W_]+", " ", value.casefold()).split())


def course_names(course: Course) -> set[str]:
    names: set[str] = set()
    for raw in (course.name, course.display_name, course.short_name):
        if not raw:
            continue
        for value in (raw, _SEMESTER.sub(" ", _BRACKETS.sub(" ", raw))):
            name = normalise(value)
            if len(name) >= MIN_NAME_LENGTH:
                names.add(name)
    return names


class CourseMatcher:
    def __init__(self, courses: Iterable[Course], current_semesters: set[int]):
        self.entries = [(course.id, course_names(course),
                         (course.semester_id in current_semesters, course.is_active)) for course in courses]
        self._cache: dict[str, int | None] = {}

    def match(self, title: str) -> int | None:
        if title not in self._cache:
            self._cache[title] = self._find(title)
        return self._cache[title]

    def _find(self, title: str) -> int | None:
        haystack = f" {normalise(title)} "
        ranked: list[tuple[tuple[int, bool, bool], int]] = []
        for course_id, names, preference in self.entries:
            # A following number makes it a different subject: "Mathematik 2".
            lengths = [len(name) for name in names
                       if re.search(rf" {re.escape(name)} (?!(?:\d+|i{{1,3}}|iv|v)\b)", haystack)]
            if lengths:
                ranked.append(((max(lengths), *preference), course_id))
        if not ranked:
            return None
        ranked.sort(reverse=True)
        if len(ranked) > 1 and ranked[0][0] == ranked[1][0]:
            return None
        return ranked[0][1]
