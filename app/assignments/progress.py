# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rules of the personal hand-in status, shared by every place that shows it."""

from typing import Literal, NamedTuple, cast

ProgressStatus = Literal["not_started", "in_progress", "submitted", "graded"]
ProgressOrigin = Literal["own", "moodle", "default"]
ConfirmedStatus = Literal["submitted", "graded"]

RANK: dict[str | None, int] = {None: 0, "not_started": 0, "in_progress": 1, "submitted": 2, "graded": 3}
HANDED_IN = frozenset({"submitted", "graded"})


class Choice(NamedTuple):
    status: str
    evidence: str | None


def confirmed(check_status: str | None) -> ConfirmedStatus | None:
    """Only an unambiguous hand-in counts; drafts, unclear and missing checks say nothing."""
    return cast(ConfirmedStatus, check_status) if check_status in HANDED_IN else None


def effective(choice: Choice | None, moodle: ConfirmedStatus | None) -> tuple[ProgressStatus, ProgressOrigin]:
    """Moodle presets the status and later moves it forward, but never back.

    A confirmation the student had already seen when choosing does not override
    that choice; only news that ranks higher than both does.
    """
    if choice is None:
        return (moodle, "moodle") if moodle else ("not_started", "default")
    if moodle and RANK[moodle] > RANK[choice.evidence] and RANK[moodle] > RANK[choice.status]:
        return moodle, "moodle"
    return cast(ProgressStatus, choice.status), "own"
