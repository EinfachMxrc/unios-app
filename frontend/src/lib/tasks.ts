// SPDX-License-Identifier: AGPL-3.0-or-later

import { request } from '@/api'
import { queryClient } from '@/offlineCache'
import { shiftMenuDay } from '@/lib/mensa'
import { emptyConfig, type Config } from '@/pages/collections/collectionModel'
import type { components } from '@/generated/api'

export type Task = components['schemas']['TaskView']
export type TasksResponse = components['schemas']['TasksView']
export type TaskStatus = Task['status']
export type TaskChanges = Partial<Pick<Task, 'title' | 'notes' | 'status' | 'due_on' | 'course_id' | 'labels'>>
export type NewTask = {
  id: string
  title: string
  due_on: string | null
  course_id: number | null
  parent_id?: string
  labels?: string[]
}

export const TASKS_PATH = '/api/tasks'
export const STATUSES: readonly TaskStatus[] = ['open', 'doing', 'done']
const SOON_DAYS = 7

/** A task with its subtasks; `due` is the earliest date still waiting on either of them. */
export type TaskNode = { task: Task; subtasks: Task[]; due: string | null }
export type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'undated' | 'done'
export const BUCKETS: readonly Bucket[] = ['overdue', 'today', 'week', 'later', 'undated', 'done']
export type TaskGroups = Record<Bucket, TaskNode[]>

const byPosition = (a: Task, b: Task) => a.position - b.position || a.created_at.localeCompare(b.created_at)

export function buildTree(tasks: readonly Task[]): TaskNode[] {
  const children = new Map<string, Task[]>()
  for (const task of tasks)
    if (task.parent_id) children.set(task.parent_id, [...(children.get(task.parent_id) ?? []), task])
  return tasks
    .filter((task) => !task.parent_id)
    .map((task) => {
      const subtasks = [...(children.get(task.id) ?? [])].sort(byPosition)
      const dates = [task, ...subtasks]
        .filter((item) => item.status !== 'done' && item.due_on)
        .map((item) => item.due_on as string)
        .sort()
      return { task, subtasks, due: task.status === 'done' ? task.due_on : (dates[0] ?? null) }
    })
}

export function bucketOf(node: TaskNode, today: string): Bucket {
  if (node.task.status === 'done') return 'done'
  if (!node.due) return 'undated'
  if (node.due < today) return 'overdue'
  if (node.due === today) return 'today'
  return node.due <= shiftMenuDay(today, SOON_DAYS) ? 'week' : 'later'
}

export function groupNodes(nodes: readonly TaskNode[], today: string): TaskGroups {
  const groups: TaskGroups = { overdue: [], today: [], week: [], later: [], undated: [], done: [] }
  for (const node of nodes) groups[bucketOf(node, today)].push(node)
  for (const bucket of BUCKETS) {
    if (bucket === 'done')
      groups.done.sort((a, b) => (b.task.completed_at ?? '').localeCompare(a.task.completed_at ?? ''))
    else groups[bucket].sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || byPosition(a.task, b.task))
  }
  return groups
}

/** Split by the campus day (`YYYY-MM-DD`). Subtasks stay with their parent. */
export function groupTasks(tasks: readonly Task[], today: string): TaskGroups {
  return groupNodes(buildTree(tasks), today)
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later'
/** How much time is left; negative days are days past the date. */
export function dueInfo(due: string, today: string): { tone: DueTone; days: number } {
  const days = Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000)
  return { tone: days < 0 ? 'overdue' : days === 0 ? 'today' : days <= SOON_DAYS ? 'soon' : 'later', days }
}

export type DueLabel = { kind: 'today' | 'tomorrow' | 'yesterday' } | { kind: 'weekday' | 'date'; value: string }

/** Near days read as words, this week as a weekday, everything else as a date. */
export function dueLabel(due: string, today: string, locale: string): DueLabel {
  if (due === today) return { kind: 'today' }
  if (due === shiftMenuDay(today, 1)) return { kind: 'tomorrow' }
  if (due === shiftMenuDay(today, -1)) return { kind: 'yesterday' }
  const date = new Date(`${due}T12:00:00Z`)
  const soon = due > today && due <= shiftMenuDay(today, 6)
  return {
    kind: soon ? 'weekday' : 'date',
    value: new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      ...(soon ? { weekday: 'long' } : { day: 'numeric', month: 'short' }),
      ...(!soon && due.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
    }).format(date),
  }
}

/** The circle on a row walks open → in progress → done → open. */
export function nextStatus(status: TaskStatus): TaskStatus {
  return status === 'open' ? 'doing' : status === 'doing' ? 'done' : 'open'
}

export type DueFilter = 'all' | 'overdue' | 'today' | 'week' | 'undated'
export type TaskFilters = { query: string; course: number | null; label: string | null; due: DueFilter }
export const EMPTY_FILTERS: TaskFilters = { query: '', course: null, label: null, due: 'all' }

const fold = (value: string) => value.toLocaleLowerCase('de')

export function sameFilters(a: TaskFilters, b: TaskFilters): boolean {
  return (
    a.course === b.course &&
    a.due === b.due &&
    a.query.trim() === b.query.trim() &&
    fold(a.label ?? '') === fold(b.label ?? '')
  )
}

/** A task shows when it, or one of its subtasks, matches. */
export function filterNodes(nodes: readonly TaskNode[], filters: TaskFilters, today: string): TaskNode[] {
  const needle = fold(filters.query.trim())
  const label = filters.label ? fold(filters.label) : null
  return nodes.filter((node) => {
    const family = [node.task, ...node.subtasks]
    if (filters.course !== null && !family.some((item) => item.course_id === filters.course)) return false
    if (label && !family.some((item) => item.labels.some((value) => fold(value) === label))) return false
    if (needle && !family.some((item) => fold(`${item.title}\n${item.notes}`).includes(needle))) return false
    return filters.due === 'all' || bucketOf(node, today) === filters.due
  })
}

export function labelsOf(tasks: readonly Task[]): string[] {
  const found = new Map<string, string>()
  for (const label of tasks.flatMap((task) => task.labels)) if (!found.has(fold(label))) found.set(fold(label), label)
  return [...found.values()].sort((a, b) => a.localeCompare(b, 'de'))
}

export type BoardColumns = Record<TaskStatus, TaskNode[]>
export function boardColumns(nodes: readonly TaskNode[]): BoardColumns {
  const columns: BoardColumns = { open: [], doing: [], done: [] }
  for (const node of [...nodes].sort((a, b) => byPosition(a.task, b.task))) columns[node.task.status].push(node)
  return columns
}

/** A card dropped on a column, in front of `beforeId` or at its end. */
export type TaskPlace = { id: string; status: TaskStatus; beforeId: string | null }

/** The list as it will look once the host has saved the move. */
export function applyMove(tasks: readonly Task[], move: TaskPlace): Task[] {
  const moved = tasks.find((task) => task.id === move.id)
  if (!moved) return [...tasks]
  const order = tasks.filter((task) => task.parent_id === moved.parent_id && task.id !== move.id).sort(byPosition)
  const index = order.findIndex((task) => task.id === move.beforeId)
  order.splice(index < 0 ? order.length : index, 0, moved)
  const positions = new Map(order.map((task, at) => [task.id, at + 1]))
  return tasks.map((task) => ({
    ...task,
    position: positions.get(task.id) ?? task.position,
    status: task.id === move.id ? move.status : task.status,
  }))
}

export function viewConfig(filters: TaskFilters, layout: 'due' | 'board'): Config {
  return {
    ...emptyConfig,
    kind: 'tasks',
    view: layout === 'board' ? 'board' : 'list',
    sort: 'date',
    max_percent: null,
    course_id: filters.course,
    tag: filters.label,
    task_due: filters.due,
    query: filters.query.trim(),
  }
}

export function filtersFromConfig(config: Config): TaskFilters {
  return { query: config.query ?? '', course: config.course_id, label: config.tag, due: config.task_due ?? 'all' }
}

function refresh() {
  return Promise.all(
    [TASKS_PATH, '/api/trash', '/api/collections', '/api/links'].map((path) =>
      queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === 'api' && typeof query.queryKey[1] === 'string' && query.queryKey[1].startsWith(path),
      }),
    ),
  )
}

const taskPath = (id: string) => `${TASKS_PATH}/${encodeURIComponent(id)}`

export async function createTask(input: NewTask) {
  const task = await request<Task>(TASKS_PATH, { method: 'POST', body: JSON.stringify(input) })
  await refresh()
  return task
}

/** A 409 means another window saved first; the list reloads either way so the next try uses fresh data. */
export async function changeTask(task: Pick<Task, 'id' | 'revision'>, changes: TaskChanges) {
  try {
    return await request<Task>(taskPath(task.id), {
      method: 'PATCH',
      body: JSON.stringify({ ...changes, expected_revision: task.revision }),
    })
  } finally {
    await refresh()
  }
}

export async function moveTask(task: Pick<Task, 'id' | 'revision'>, place: Omit<TaskPlace, 'id'>) {
  try {
    return await request<Task>(`${taskPath(task.id)}/move`, {
      method: 'POST',
      body: JSON.stringify({ expected_revision: task.revision, status: place.status, before_id: place.beforeId }),
    })
  } finally {
    await refresh()
  }
}

export async function trashTask(id: string) {
  await request(`${taskPath(id)}/trash`, { method: 'POST' })
  await refresh()
}

export async function restoreTask(id: string) {
  await request(`/api/trash/task/${encodeURIComponent(id)}/restore`, { method: 'POST' })
  await refresh()
}
