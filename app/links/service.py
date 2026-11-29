# SPDX-License-Identifier: AGPL-3.0-or-later

"""Resolve, validate and traverse semantic relationships between study objects."""

from datetime import datetime
from itertools import zip_longest
from typing import Literal, cast

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError

from app.db.models import LinkEdge, utc_now
from app.entities import repository as entities
from app.entities.schema import (
    EntityKind,
    EntityRef,
    RelationKind,
    catalog,
    relationship,
    title_field,
)
from app.links import repository


class LinkTargetView(EntityRef):
    title: str
    url: str
    # Course name, so two entries with the same title stay distinguishable.
    context: str | None = None


class ContextItemView(BaseModel):
    """A relation the entry already carries itself (its course, its source file, ...)."""

    relation: EntityKind
    target: LinkTargetView


# Column on an entry that points at another entry, and the kind it points at.
_PARENTS: tuple[tuple[str, EntityKind], ...] = (
    ("course_id", "course"), ("resource_id", "resource"), ("assignment_id", "assignment"),
    ("note_id", "note"), ("topic_id", "topic"), ("jot_id", "jot"),
)
_ATTEMPT_TASKS: dict[EntityKind, EntityKind] = {
    "coding_attempt": "coding_task", "assessment_attempt": "assessment_task",
}
_CONTEXT_LIMIT = 20


class LinkItemView(BaseModel):
    id: int
    # Not `RelationKind`: an edge can also carry an internal, non-catalog
    # relation such as "wikilink" (see app/notes/wikilinks.py) that a user can
    # never choose when creating a link (LinkInput.relation stays the strict
    # RelationKind), but that a response listing existing edges must still be
    # able to echo back instead of silently dropping the edge.
    relation: str
    label: str
    direction: Literal["outgoing", "incoming"]
    target: LinkTargetView
    created_at: datetime


def _url(session, kind: EntityKind, item) -> str:
    if kind == "course":
        return f"/courses/{item.id}"
    if kind == "resource":
        version_id = repository.latest_version_id(session, item.id)
        return f"/material/{version_id}" if version_id else f"/courses/{item.course_id}#resource-{item.id}"
    if kind == "assignment":
        return f"/courses/{item.course_id}#assignment-{item.id}"
    if kind == "deadline":
        # A Moodle deadline is best read at its assignment; free dates stay in the list.
        if item.assignment_id and item.course_id:
            return f"/courses/{item.course_id}#assignment-{item.assignment_id}"
        return f"/deadlines#deadline-{item.id}"
    if kind in _ATTEMPT_TASKS:
        area = "coding" if kind == "coding_attempt" else "assessment"
        return f"/{area}?task={item.task_id}"
    patterns: dict[EntityKind, str] = {
        "project": "/projects/{}", "topic": "/learning?topic={}", "exam": "/exams#exam-{}", "exercise": "/learning",
        "jot": "/jots#jot-{}", "assessment_task": "/assessment?task={}", "coding_task": "/coding?task={}",
        "note": "/notes?id={}", "task": "/tasks/{}", "voice_memo": "/voice#memo-{}", "clip": "/inbox#clip-{}",
    }
    return patterns[kind].format(item.id)


def target(session, ref: EntityRef) -> LinkTargetView:
    item = entities.get(session, ref.type, ref.id)
    if item is None:
        raise HTTPException(404, "Verknüpfungsziel nicht gefunden")
    course_id = getattr(item, "course_id", None)
    return LinkTargetView(type=ref.type, id=str(item.id), title=str(getattr(item, title_field(ref.type)))[:120],
                          url=_url(session, ref.type, item),
                          context=repository.course_name(session, course_id) if course_id else None)


def candidates(session, term: str) -> list[LinkTargetView]:
    needle = term.strip()
    if len(needle) < 2:
        return []
    per_kind = [[target(session, EntityRef(type=schema.kind, id=str(item.id)))
                 for item in entities.search(session, schema.kind, needle)]
                for schema in catalog().entities]
    # One hit of every kind comes before the second of any, so many materials never
    # crowd out the one matching task; titles that start with the term lead.
    mixed = [row for rank in zip_longest(*per_kind) for row in rank if row is not None]
    mixed.sort(key=lambda row: not row.title.casefold().startswith(needle.casefold()))
    return mixed[:24]


def context(session, ref: EntityRef) -> list[ContextItemView]:
    """What the entry belongs to and what grew out of it, read from its own columns."""
    source = target(session, ref)
    if source.type == "course":
        return []  # A course contains nearly everything; its own page lists that.
    item = entities.get(session, source.type, source.id)
    related: list[tuple[EntityKind, str]] = [
        (kind, str(value)) for column, kind in _PARENTS
        if (value := getattr(item, column, None)) is not None
    ]
    task_kind = _ATTEMPT_TASKS.get(source.type)
    if task_kind:
        related.append((task_kind, str(getattr(item, "task_id", ""))))
    related.extend(repository.children(session, source.type, source.id, _CONTEXT_LIMIT))
    result = []
    for kind, object_id in related:
        try:
            other = target(session, EntityRef(type=kind, id=object_id))
        except (HTTPException, ValidationError):
            continue  # In the trash or gone.
        result.append(ContextItemView(relation=kind, target=other))
    return result


def links(session, ref: EntityRef) -> list[LinkItemView]:
    source = target(session, ref)
    result = []
    for edge in repository.for_ref(session, source.type, source.id):
        outgoing = edge.from_type == source.type and edge.from_id == source.id
        other_type = edge.to_type if outgoing else edge.from_type
        other_id = edge.to_id if outgoing else edge.from_id
        try:
            other = target(session, EntityRef(type=cast(EntityKind, other_type), id=other_id))
        except (HTTPException, ValidationError):
            continue  # Deleted objects leave a historical edge but cannot be opened.
        if edge.relation == "wikilink":
            # Auto-generated from a note's [[Title]] body text (see
            # app/notes/wikilinks.py) — not part of the user-facing relation
            # catalog, so it has no RelationshipDefinition to look up.
            forward_label, reverse_label = "erwähnt", "erwähnt in"
        else:
            try:
                relation = relationship(cast(RelationKind, edge.relation))
            except StopIteration:
                continue  # Unknown relation kind from a future schema version.
            forward_label, reverse_label = relation.forward_label, relation.reverse_label
        result.append(LinkItemView(id=edge.id, relation=edge.relation,
                                   label=forward_label if outgoing else reverse_label,
                                   direction="outgoing" if outgoing else "incoming",
                                   target=other, created_at=edge.created_at))
    return result


def _would_cycle(session, source: EntityRef, destination: EntityRef, relation: RelationKind) -> bool:
    pending = [destination]
    visited: set[tuple[str, str]] = set()
    while pending:
        current = pending.pop()
        key = (current.type, current.id)
        if key == (source.type, source.id):
            return True
        if key in visited:
            continue
        visited.add(key)
        if len(visited) > 10000:
            raise HTTPException(422, "Beziehungsgraph zu groß für sichere Kreisprüfung")
        pending.extend(EntityRef(type=cast(EntityKind, edge.to_type), id=edge.to_id)
                       for edge in repository.outgoing(session, current.type, current.id, relation))
    return False


def create(session, source: EntityRef, destination: EntityRef, relation_kind: RelationKind) -> LinkItemView:
    left, right = target(session, source), target(session, destination)
    if left.type == right.type and left.id == right.id:
        raise HTTPException(422, "Ein Objekt kann nicht mit sich selbst verknüpft werden")
    relation = relationship(relation_kind)
    first, second = (left, right)
    if relation.symmetric and (left.type, left.id) > (right.type, right.id):
        first, second = right, left
    edge = repository.matching(session, first.type, first.id, second.type, second.id, relation.kind)
    if edge is None:
        if relation.kind in {"prerequisite", "part_of"} and _would_cycle(session, source, destination, relation.kind):
            raise HTTPException(422, "Diese Beziehung würde einen Kreis erzeugen")
        edge = repository.add(session, LinkEdge(from_type=first.type, from_id=first.id,
                                                to_type=second.type, to_id=second.id,
                                                relation=relation.kind, created_at=utc_now()))
    return LinkItemView(id=edge.id, relation=relation.kind, label=relation.forward_label,
                        direction="outgoing", target=right, created_at=edge.created_at)


def unlink(session, edge_id: int) -> None:
    edge = repository.get(session, edge_id)
    if edge is None:
        raise HTTPException(404, "Verknüpfung nicht gefunden")
    from app.local_actions.repository import record

    entity = entities.get(session, cast(EntityKind, edge.from_type), edge.from_id)
    course_id = getattr(entity, "course_id", None) if edge.from_type != "course" else int(edge.from_id)
    record(session, "relation", edge_id, {key: getattr(edge, key) for key in
           ("from_type", "from_id", "to_type", "to_id", "relation")}, 0, course_id=course_id)
    repository.remove(session, edge)
