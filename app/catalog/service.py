# SPDX-License-Identifier: AGPL-3.0-or-later
"""List bounds shared by the HTTP-facing workspace."""
from datetime import UTC, datetime, timedelta, tzinfo

from app.catalog.repository import CatalogRepository

PREVIEW_LENGTH = 180


def week_start(zone: tzinfo, now: datetime | None = None) -> datetime:
    """Monday 00:00 local time, as the naive UTC value the database stores."""
    local = (now or datetime.now(zone)).astimezone(zone)
    monday = (local - timedelta(days=local.weekday())).date()
    return datetime(monday.year, monday.month, monday.day, tzinfo=zone).astimezone(UTC).replace(tzinfo=None)


def preview_text(body: str) -> str:
    text = ' '.join(body.split())
    return text if len(text) <= PREVIEW_LENGTH else text[:PREVIEW_LENGTH].rstrip() + '…'


class CatalogService:
    def __init__(self, repository: CatalogRepository):
        self.repository = repository

    @staticmethod
    def validate(offset, limit):
        if offset < 0 or not 1 <= limit <= 100:
            raise ValueError('Ungültiger Listenbereich')

    def versions(self, resource_id, offset, limit):
        self.validate(offset, limit)
        return self.repository.versions(resource_id, offset, limit)

    def course(self, course_id, offset, limit, query, resource_id, serialize):
        self.validate(offset, limit)
        data = self.repository.course(course_id, offset, limit, query.strip(), resource_id)
        result = {key: [serialize(row) for row in data[key]] for key in
                  ('resources', 'sections', 'group_assignments', 'assignments', 'announcements', 'semesters')}
        versions = {row.id: [] for row in data['resources']}
        for row in data['current_versions']:
            versions[row.resource_id].append(serialize(row))
        return {**result, 'versions': versions, 'course': serialize(data['course']), 'page': data['page']}

    def notes(self, course_id, offset, limit, query, serialize, sort='updated', descending=True):
        self.validate(offset, limit)
        rows, courses, previews, info = self.repository.note_page(
            course_id, offset, limit, query.strip(), sort, descending)
        return {'notes': [{**serialize(note), 'course_name': name,
                           'preview': preview_text(previews.get(note.id, ''))} for note, name in rows],
                'courses': [serialize(course) for course in courses], 'page': info}

    def jots(self, course_id, offset, limit, jot_id, serialize, preset='all', since=None):
        self.validate(offset, limit)
        rows, tasks, courses, notes, counts, info = self.repository.jot_page(
            course_id, offset, limit, jot_id, preset, since)
        return {'jots': [{**serialize(item), 'task_id': tasks[item.id][0] if item.id in tasks else None,
                         'task_course_id': tasks[item.id][1] if item.id in tasks else None} for item in rows],
                'courses': [serialize(course) for course in courses],
                'notes': [{**serialize(note), 'course_name': name} for note, name in notes],
                'counts': counts, 'page': info}
