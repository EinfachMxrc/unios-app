// SPDX-License-Identifier: AGPL-3.0-or-later
import { dateFromApi } from '@/api'
import type { Assignment, CourseSummary, CourseTask } from '@/types'

export type TaskState = CourseTask['state']
/** The task as the course knows it, plus what was read about its hand-in (when available). */
export type TaskRow = { assignment: Assignment; extra: CourseTask | null; state: TaskState; due: string | null }
export type TaskGroup = { key: 'todo' | 'past' | 'done' | 'removed'; rows: TaskRow[] }

function fallbackState(assignment: Assignment, now: number): TaskState {
  if (assignment.removed_upstream) return 'removed'
  // Without a read hand-in state nothing may be called done or overdue.
  return assignment.due_at && dateFromApi(assignment.due_at).getTime() < now ? 'past' : 'open'
}

export function taskRows(
  assignments: Assignment[],
  summary: CourseSummary | null,
  now: number = Date.now(),
): TaskRow[] {
  const extras = new Map(summary?.assignments.map((item) => [item.id, item]))
  return assignments.map((assignment) => {
    const extra = extras.get(assignment.id) ?? null
    const removed = assignment.removed_upstream
    return {
      assignment,
      extra,
      state: removed ? 'removed' : (extra?.state ?? fallbackState(assignment, now)),
      due: extra?.submission?.extension_at ?? assignment.due_at,
    }
  })
}

const time = (row: TaskRow, missing: number) => (row.due ? dateFromApi(row.due).getTime() : missing)

export function groupTasks(rows: TaskRow[]): TaskGroup[] {
  const soonest = (a: TaskRow, b: TaskRow) =>
    Number(b.state === 'overdue') - Number(a.state === 'overdue') ||
    time(a, Number.MAX_SAFE_INTEGER) - time(b, Number.MAX_SAFE_INTEGER)
  const latest = (a: TaskRow, b: TaskRow) => time(b, 0) - time(a, 0)
  const groups: TaskGroup[] = [
    { key: 'todo', rows: rows.filter((row) => row.state === 'open' || row.state === 'overdue').sort(soonest) },
    { key: 'past', rows: rows.filter((row) => row.state === 'past').sort(latest) },
    { key: 'done', rows: rows.filter((row) => row.state === 'done').sort(latest) },
    { key: 'removed', rows: rows.filter((row) => row.state === 'removed').sort(latest) },
  ]
  return groups.filter((group) => group.rows.length)
}

/** What to say about a hand-in; null when there is nothing worth a label. */
export function statusLabel(row: TaskRow) {
  const status = row.extra?.submission?.status
  if (row.state === 'done' && status === 'graded') return { key: 'status_graded', tone: 'done' } as const
  if (row.state === 'done' && status === 'submitted') return { key: 'status_submitted', tone: 'done' } as const
  if (row.extra?.personal_status === 'done') return { key: 'status_markedDone', tone: 'done' } as const
  if (status === 'draft') return { key: 'status_draft', tone: row.state === 'overdue' ? 'late' : 'warn' } as const
  if (row.state === 'overdue') return { key: 'status_none', tone: 'late' } as const
  if (row.extra?.personal_status === 'working') return { key: 'status_working', tone: 'warn' } as const
  if (status === 'none' && row.state === 'open') return { key: 'status_none', tone: 'plain' } as const
  if (row.state === 'past') return { key: 'status_unknown', tone: 'plain' } as const
  return null
}
