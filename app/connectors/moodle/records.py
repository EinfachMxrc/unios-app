# SPDX-License-Identifier: AGPL-3.0-or-later
"""Pure parsers for the Moodle answers that describe the learner's own results.

Moodle sends grades and feedback as small HTML fragments. Everything leaving
this module is plain, bounded text so no markup ever reaches storage or the UI.
"""

from bs4 import BeautifulSoup

from app.connectors.base import RemoteGradeItem, RemoteSubmission

MAX_FEEDBACK = 5_000
_EMPTY_VALUES = {"", "-", "–", "—"}
_ITEM_TYPES = {"course", "category", "mod", "manual"}


def plain_text(value: object, limit: int) -> str:
    if not isinstance(value, str):
        return ""
    markup = BeautifulSoup(value[: limit * 4], "html.parser")
    for tag in markup(["script", "style"]):
        tag.decompose()
    for tag in markup(["br", "p", "li", "div"]):
        tag.append("\n")
    lines = (" ".join(line.split()) for line in markup.get_text().replace("\xa0", " ").split("\n"))
    return "\n".join(line for line in lines if line)[:limit]


def _value(value: object, limit: int = 200) -> str | None:
    text = " ".join(plain_text(value, limit).split())
    return None if text in _EMPTY_VALUES else text


def _stamp(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        return None
    return int(value)


def _number(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


def _dictionary(value: object) -> dict:
    return value if isinstance(value, dict) else {}


def feedback_text(feedback: object) -> str | None:
    plugins = _dictionary(feedback).get("plugins")
    for plugin in plugins if isinstance(plugins, list) else []:
        if not isinstance(plugin, dict) or plugin.get("type") not in {"comments", "feedbackcomments"}:
            continue
        fields = plugin.get("editorfields")
        for field in fields if isinstance(fields, list) else []:
            if isinstance(field, dict) and isinstance(field.get("text"), str):
                return plain_text(field["text"], MAX_FEEDBACK) or None
    return None


def submission_status(payload: object) -> str:
    """none, draft, submitted, graded or unclear; never guess "not handed in"."""
    data = _dictionary(payload)
    attempt = _dictionary(data.get("lastattempt") or data.get("status"))
    raw = _dictionary(attempt.get("submission")).get("status")
    if data.get("warnings") or (raw is not None and
                                (not isinstance(raw, str) or raw not in {"new", "draft", "submitted"})):
        return "unclear"
    # Team assignments keep the hand-in on the group's submission.
    team = _dictionary(attempt.get("teamsubmission")).get("status")
    if raw == "submitted" or team == "submitted":
        return "graded" if attempt.get("graded") is True else "submitted"
    if raw == "draft" or team == "draft":
        return "draft"
    if not attempt:
        return "unclear"
    # Offline assignments are graded without anything ever being handed in.
    return "graded" if attempt.get("graded") is True else "none"


def parse_remote_submission(payload: object) -> RemoteSubmission:
    data = _dictionary(payload)
    attempt = _dictionary(data.get("lastattempt") or data.get("status"))
    submission = _dictionary(attempt.get("teamsubmission") or attempt.get("submission"))
    feedback = _dictionary(data.get("feedback"))
    status = submission_status(payload)
    return RemoteSubmission(
        status=status,
        grade=_value(feedback.get("gradefordisplay")),
        feedback=feedback_text(feedback),
        submitted_timestamp=_stamp(submission.get("timemodified")) if status in {"submitted", "graded"} else None,
        extension_timestamp=_stamp(attempt.get("extensionduedate")),
    )


def parse_grade_items(payload: object, course_key: str) -> list[RemoteGradeItem] | None:
    """The learner's gradebook of one course, or None when the answer cannot be trusted."""
    users = _dictionary(payload).get("usergrades")
    if not isinstance(users, list):
        return None
    if not users:
        return []
    items = _dictionary(users[0]).get("gradeitems")
    if len(users) != 1 or not isinstance(items, list):
        return None
    result: list[RemoteGradeItem] = []
    for position, item in enumerate(items):
        if not isinstance(item, dict) or _number(item.get("id")) is None:
            return None
        item_type = item.get("itemtype") if item.get("itemtype") in _ITEM_TYPES else "manual"
        module = item.get("itemmodule") if isinstance(item.get("itemmodule"), str) else None
        instance = _number(item.get("iteminstance"))
        hidden = item.get("gradeishidden") is True
        result.append(RemoteGradeItem(
            key=f"{course_key}:{item['id']}",
            name=plain_text(item.get("itemname"), 500),
            item_type=str(item_type),
            module=module[:40] if module else None,
            assignment_key=f"{course_key}:{instance}" if module == "assign" and instance else None,
            grade=None if hidden else _value(item.get("gradeformatted")),
            grade_range=_value(item.get("rangeformatted"), 100),
            percentage=None if hidden else _value(item.get("percentageformatted"), 50),
            weight=_value(item.get("weightformatted"), 50),
            feedback=None if hidden else plain_text(item.get("feedback"), MAX_FEEDBACK) or None,
            graded_timestamp=_stamp(item.get("gradedategraded")),
            position=position,
        ))
    return result
