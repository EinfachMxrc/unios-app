// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PeekTarget } from '@/components/TaskPeekDrawer'
import type { components } from '@/generated/api'
import { campusClock } from '@/lib/mensa'
import { timetableDate } from '@/lib/timetable'

export type DeadlineOverview = components['schemas']['DeadlineOverview']
export type DeadlineItem = components['schemas']['DeadlineItem']
export type DeadlineGroupId = DeadlineOverview['groups'][number]['id']

export const DEADLINE_OVERVIEW_PATH = '/api/deadlines/overview'

export type Remaining = {
  key: 'noDate' | 'overToday' | 'daysOver' | 'dueToday' | 'tomorrow' | 'inDays'
  count: number
  tone: 'over' | 'today' | 'soon' | 'calm'
}

const campusDay = (value: Date) => campusClock(value, 'Europe/Berlin').day

/** Whole campus days until (or since) the deadline; a passed time is overdue even today. */
export function remaining(dueAt: string | null, now: Date): Remaining {
  if (!dueAt) return { key: 'noDate', count: 0, tone: 'calm' }
  const due = timetableDate(dueAt)
  const days = Math.round((Date.parse(campusDay(due)) - Date.parse(campusDay(now))) / 86_400_000)
  if (due.getTime() < now.getTime())
    return days === 0 ? { key: 'overToday', count: 0, tone: 'over' } : { key: 'daysOver', count: -days, tone: 'over' }
  if (days === 0) return { key: 'dueToday', count: 0, tone: 'today' }
  if (days === 1) return { key: 'tomorrow', count: 1, tone: 'soon' }
  return { key: 'inDays', count: days, tone: days <= 3 ? 'soon' : 'calm' }
}

/** Assignments open as such, so that their hand-in status and course links are there. */
export function peekTarget(item: Pick<DeadlineItem, 'assignment_id' | 'deadline_id'>): PeekTarget {
  const deadlineId = item.deadline_id ?? undefined
  return item.assignment_id
    ? { kind: 'assignment', id: item.assignment_id, deadlineId }
    : { kind: 'deadline', id: item.deadline_id!, deadlineId }
}
