# SPDX-License-Identifier: AGPL-3.0-or-later

"""Short readable identifiers such as NOT-12 or JOT-3."""

import re

NOTE_PREFIX = "NOT"
JOT_PREFIX = "JOT"

# Nine digits stay far below SQLite's integer limit, so a typed code can never overflow a query.
_CODE = re.compile(rf"\s*({NOTE_PREFIX}|{JOT_PREFIX})-([1-9][0-9]{{0,8}})\s*", re.IGNORECASE)


def format_code(prefix: str, number: int | None) -> str | None:
    return None if number is None else f"{prefix}-{number}"


def parse_code(value: str) -> tuple[str, int] | None:
    """("NOT", 12) for "not-12"; None for anything that is not exactly one code."""
    match = _CODE.fullmatch(value)
    return (match[1].upper(), int(match[2])) if match else None
