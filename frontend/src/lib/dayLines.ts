// SPDX-License-Identifier: AGPL-3.0-or-later

import { timetableDate } from '@/lib/timetable'

export type DayLine = {
  key: 'dayDueTasks' | 'dayDeadlines' | 'daySessions' | 'dayCards' | 'dayNothing' | 'dayNoTimetable'
  count: number
  /** The list the line opens. */
  to: string
  /** Waiting since today or earlier. */
  now: boolean
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export function deadlinesWithinWeek(deadlines: readonly { due_at: string }[], now: Date): number {
  return deadlines.filter((item) => {
    const left = timetableDate(item.due_at).getTime() - now.getTime()
    return left >= 0 && left <= WEEK_MS
  }).length
}

/**
 * What the date card in the sidebar says, most pressing first. `subscribed` is
 * null while the timetable state is still unknown.
 */
export function dayLines(input: {
  dueTasks: number
  deadlines: number
  sessions: number
  dueCards: number
  subscribed: boolean | null
}): DayLine[] {
  const lines: DayLine[] = [
    { key: 'dayDueTasks', count: input.dueTasks, to: '/deadlines#tasks', now: true },
    { key: 'dayDeadlines', count: input.deadlines, to: '/deadlines', now: false },
    { key: 'daySessions', count: input.sessions, to: '/deadlines#timetable', now: false },
    { key: 'dayCards', count: input.dueCards, to: '/study', now: true },
  ]
  const waiting = lines.filter((line) => line.count > 0)
  if (waiting.length) return waiting
  if (input.subscribed === null) return []
  return [{ key: input.subscribed ? 'dayNothing' : 'dayNoTimetable', count: 0, to: '/deadlines#timetable', now: false }]
}
