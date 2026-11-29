# SPDX-License-Identifier: AGPL-3.0-or-later

"""Persistence queries for the semantic relationship graph."""

from typing import Any

from sqlalchemy import and_, or_, select

from app.db.models import (
    Course,
    Deadline,
    Exercise,
    Jot,
    LinkEdge,
    Note,
    ResourceVersion,
)
from app.entities.schema import EntityKind

# Parent kind -> (child kind, child model, column on the child naming the parent).
_CHILDREN: dict[str, tuple[EntityKind, Any, str]] = {
    "note": ("jot", Jot, "note_id"),
    "resource": ("note", Note, "resource_id"),
    "assignment": ("deadline", Deadline, "assignment_id"),
    "topic": ("exercise", Exercise, "topic_id"),
}


def latest_version_id(session, resource_id: int) -> int | None:
    return session.scalar(select(ResourceVersion.id).where(ResourceVersion.resource_id == resource_id)
                          .order_by(ResourceVersion.version.desc()).limit(1))


def course_name(session, course_id: int) -> str | None:
    course = session.get(Course, course_id)
    return None if course is None else course.name


def children(session, kind: str, object_id: str, limit: int) -> list[tuple[EntityKind, str]]:
    found = _CHILDREN.get(kind)
    if found is None:
        return []
    child_kind, model, column = found
    key: int | str = object_id if kind == "note" else int(object_id)
    rows = session.scalars(select(model).where(getattr(model, column) == key)
                           .order_by(model.id).limit(limit)).all()
    return [(child_kind, str(row.id)) for row in rows]


def for_ref(session, kind: str, object_id: str) -> list[LinkEdge]:
    return list(session.scalars(select(LinkEdge).where(or_(
        and_(LinkEdge.from_type == kind, LinkEdge.from_id == object_id),
        and_(LinkEdge.to_type == kind, LinkEdge.to_id == object_id),
    )).order_by(LinkEdge.created_at.desc(), LinkEdge.id.desc())).all())


def outgoing(session, kind: str, object_id: str, relation: str) -> list[LinkEdge]:
    return list(session.scalars(select(LinkEdge).where(
        LinkEdge.from_type == kind, LinkEdge.from_id == object_id,
        LinkEdge.relation == relation,
    )).all())


def matching(session, from_type: str, from_id: str, to_type: str, to_id: str, relation: str) -> LinkEdge | None:
    return session.scalar(select(LinkEdge).where(
        LinkEdge.from_type == from_type, LinkEdge.from_id == from_id,
        LinkEdge.to_type == to_type, LinkEdge.to_id == to_id,
        LinkEdge.relation == relation,
    ))


def get(session, edge_id: int) -> LinkEdge | None:
    return session.get(LinkEdge, edge_id)


def add(session, edge: LinkEdge) -> LinkEdge:
    session.add(edge)
    session.commit()
    session.refresh(edge)
    return edge


def remove(session, edge: LinkEdge) -> None:
    session.delete(edge)
    session.commit()
