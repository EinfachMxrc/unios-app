// SPDX-License-Identifier: AGPL-3.0-or-later

import { request, useApi } from '@/api'
import { queryClient } from '@/offlineCache'
import type { components } from '@/generated/api'

export type PinItem = components['schemas']['PinView']
export type PinKind = PinItem['kind']

/** The one list every pin button and the pinned page read. */
export function usePins() {
  return useApi<{ pins: PinItem[] }>('/api/pins')
}

export async function setPinned(kind: PinKind, id: string, pinned: boolean) {
  await request(`/api/pins/${kind}/${encodeURIComponent(id)}`, { method: pinned ? 'PUT' : 'DELETE' })
  await queryClient.invalidateQueries({ queryKey: ['api', '/api/pins'] })
}

/** The order kinds appear in inside a course. */
export const PIN_KIND_ORDER: PinKind[] = [
  'course',
  'assignment',
  'deadline',
  'exam',
  'task',
  'note',
  'jot',
  'resource',
  'clip',
  'voice',
  'project',
  'topic',
  'exercise',
  'assessment_task',
  'assessment_attempt',
  'coding_task',
  'coding_attempt',
  'collection',
]

export type PinCourseGroup = {
  courseId: number | null
  courseName: string | null
  count: number
  kinds: { kind: PinKind; items: PinItem[] }[]
}

/** Pins by course (alphabetical, entries without a course last) and inside by kind. */
export function groupPins(pins: PinItem[], locale: string): PinCourseGroup[] {
  const courses = new Map<number | null, PinItem[]>()
  for (const pin of pins) {
    const key = pin.course_name ? pin.course_id : null
    courses.set(key, [...(courses.get(key) ?? []), pin])
  }
  return [...courses.entries()]
    .map(([courseId, items]) => ({
      courseId,
      courseName: courseId === null ? null : (items[0].course_name ?? null),
      count: items.length,
      kinds: PIN_KIND_ORDER.map((kind) => ({ kind, items: items.filter((item) => item.kind === kind) })).filter(
        (group) => group.items.length > 0,
      ),
    }))
    .sort((a, b) =>
      a.courseName === null ? 1 : b.courseName === null ? -1 : a.courseName.localeCompare(b.courseName, locale),
    )
}
