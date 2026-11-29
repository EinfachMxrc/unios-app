# SPDX-License-Identifier: AGPL-3.0-or-later
"""Queries behind the file pages. Which entries count is decided by the service."""

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.db.models import Course, InboxClip, Resource, ResourceVersion

# The newest version of each material, joined once instead of queried per row.
_latest = (select(ResourceVersion.resource_id, func.max(ResourceVersion.version).label("version"))
           .group_by(ResourceVersion.resource_id).subquery())


def _with_latest_version():
    return (select(Resource, ResourceVersion)
            .outerjoin(_latest, _latest.c.resource_id == Resource.id)
            .outerjoin(ResourceVersion, and_(ResourceVersion.resource_id == Resource.id,
                                             ResourceVersion.version == _latest.c.version)))


def manual_materials(session: Session) -> list[tuple[Resource, ResourceVersion | None]]:
    rows = session.execute(_with_latest_version().where(Resource.source == "manual")).all()
    return [(row[0], row[1]) for row in rows]


def web_clips(session: Session, limit: int) -> list[InboxClip]:
    return list(session.scalars(select(InboxClip).where(InboxClip.kind == "web")
                                .order_by(InboxClip.created_at.desc()).limit(limit)))


def course_names(session: Session) -> dict[int, str]:
    return {course.id: course.display_name or course.name for course in session.scalars(select(Course))}


def collections(session: Session, sources: tuple[str, ...], hidden_group: str) -> list[tuple[Course, int]]:
    rows = session.execute(
        select(Course, func.count(Resource.id))
        .outerjoin(Resource, and_(Resource.course_id == Course.id, Resource.group_category != hidden_group))
        .where(Course.source.in_(sources)).group_by(Course.id).order_by(Course.name)).all()
    return [(row[0], row[1]) for row in rows]


def collection_materials(session: Session, course_id: int,
                         hidden_group: str) -> list[tuple[Resource, ResourceVersion | None]]:
    """All materials of one portal collection, newest first. A collection holds a few hundred at most."""
    changed = func.coalesce(ResourceVersion.downloaded_at, Resource.last_seen_at)
    rows = session.execute(_with_latest_version()
                           .where(Resource.course_id == course_id, Resource.group_category != hidden_group)
                           .order_by(changed.desc(), Resource.id.desc())).all()
    return [(row[0], row[1]) for row in rows]
