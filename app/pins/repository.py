# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read and write pins and the entries they point to. Business rules live in the service."""

from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.db.models import Course, Pin, ResourceVersion, utc_now


def find(session: Session, kind: str, object_id: str) -> Pin | None:
    return session.scalar(select(Pin).where(Pin.object_type == kind, Pin.object_id == object_id))


def newest_first(session: Session) -> list[Pin]:
    return list(session.scalars(select(Pin).order_by(Pin.created_at.desc(), Pin.id.desc())))


def ensure(session: Session, kind: str, object_id: str) -> Pin:
    """The pin of one entry, created when missing. Two requests at once still leave one pin."""
    session.execute(insert(Pin).values(object_type=kind, object_id=object_id, created_at=utc_now())
                    .on_conflict_do_nothing(index_elements=["object_type", "object_id"]))
    pin = find(session, kind, object_id)
    assert pin is not None  # inserted just now or already there
    return pin


def remove(session: Session, kind: str, object_id: str) -> None:
    session.execute(delete(Pin).where(Pin.object_type == kind, Pin.object_id == object_id))


def move(session: Session, kind: str, source_id: str, target_id: str) -> None:
    """Point the pin of a merged entry at the survivor, which keeps at most one pin."""
    pin = find(session, kind, source_id)
    if pin is None:
        return
    if find(session, kind, target_id) is None:
        pin.object_id = target_id
    else:
        session.delete(pin)
    session.flush()


def entry(session: Session, model: Any, key: int | str) -> Any:
    return session.get(model, key)


def latest_version(session: Session, resource_id: int) -> ResourceVersion | None:
    return session.scalar(select(ResourceVersion).where(ResourceVersion.resource_id == resource_id)
                          .order_by(ResourceVersion.version.desc()).limit(1))


def course_names(session: Session, course_ids: set[int]) -> dict[int, str]:
    if not course_ids:
        return {}
    rows = session.scalars(select(Course).where(Course.id.in_(course_ids)))
    return {course.id: course.display_name or course.name for course in rows}
