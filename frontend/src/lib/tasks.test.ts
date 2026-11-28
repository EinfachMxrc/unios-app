// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from 'vitest'
import {
  applyMove,
  boardColumns,
  buildTree,
  dueInfo,
  dueLabel,
  EMPTY_FILTERS,
  filterNodes,
  filtersFromConfig,
  groupTasks,
  labelsOf,
  nextStatus,
  sameFilters,
  viewConfig,
  type Task,
} from './tasks'

const TODAY = '2026-11-28'

function task(id: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    notes: '',
    status: 'open',
    due_on: null,
    course_id: null,
    course_name: null,
    parent_id: null,
    position: 0,
    labels: [],
    subtask_total: 0,
    subtask_done: 0,
    revision: 1,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    completed_at: null,
    ...extra,
  }
}

const ids = (items: { task: Task }[]) => items.map((item) => item.task.id)

describe('buildTree', () => {
  test('nests subtasks under their parent in manual order', () => {
    const tree = buildTree([
      task('parent'),
      task('second', { parent_id: 'parent', position: 2 }),
      task('first', { parent_id: 'parent', position: 1 }),
    ])

    expect(ids(tree)).toEqual(['parent'])
    expect(tree[0].subtasks.map((item) => item.id)).toEqual(['first', 'second'])
  })

  test('takes the earliest open subtask date when it comes before the own date', () => {
    const tree = buildTree([
      task('parent', { due_on: '2026-12-10' }),
      task('done', { parent_id: 'parent', due_on: '2026-11-01', status: 'done' }),
      task('open', { parent_id: 'parent', due_on: '2026-11-30' }),
    ])

    expect(tree[0].due).toBe('2026-11-30')
  })
})

describe('groupTasks', () => {
  test('sorts open tasks into overdue, today, next seven days, later and undated', () => {
    const groups = groupTasks(
      [
        task('late', { due_on: '2026-11-27' }),
        task('now', { due_on: TODAY }),
        task('week', { due_on: '2026-12-05' }),
        task('later', { due_on: '2026-12-06' }),
        task('open'),
        task('finished', { status: 'done', due_on: '2026-11-01' }),
      ],
      TODAY,
    )

    expect(ids(groups.overdue)).toEqual(['late'])
    expect(ids(groups.today)).toEqual(['now'])
    expect(ids(groups.week)).toEqual(['week'])
    expect(ids(groups.later)).toEqual(['later'])
    expect(ids(groups.undated)).toEqual(['open'])
    expect(ids(groups.done)).toEqual(['finished'])
  })

  test('orders a group by date and then by manual position', () => {
    const groups = groupTasks(
      [
        task('b', { due_on: '2026-12-02', position: 1 }),
        task('c', { due_on: '2026-12-01', position: 3 }),
        task('a', { due_on: '2026-12-01', position: 2 }),
      ],
      TODAY,
    )

    expect(ids(groups.week)).toEqual(['a', 'c', 'b'])
  })
})

describe('dueInfo', () => {
  test('counts the days that are left or have passed', () => {
    expect(dueInfo('2026-11-25', TODAY)).toEqual({ tone: 'overdue', days: -3 })
    expect(dueInfo(TODAY, TODAY)).toEqual({ tone: 'today', days: 0 })
    expect(dueInfo('2026-12-05', TODAY)).toEqual({ tone: 'soon', days: 7 })
    expect(dueInfo('2026-12-06', TODAY)).toEqual({ tone: 'later', days: 8 })
  })
})

describe('filterNodes', () => {
  const tree = buildTree([
    task('exam', { course_id: 1, labels: ['Klausur'], title: 'Altklausur rechnen' }),
    task('project', { course_id: 2 }),
    task('step', { parent_id: 'project', title: 'Quellen sammeln', labels: ['lesen'], due_on: '2026-11-27' }),
  ])
  const pick = (filters: Partial<typeof EMPTY_FILTERS>) =>
    ids(filterNodes(tree, { ...EMPTY_FILTERS, ...filters }, TODAY))

  test('matches course, label, text and due date, also through subtasks', () => {
    expect(pick({ course: 1 })).toEqual(['exam'])
    expect(pick({ label: 'klausur' })).toEqual(['exam'])
    expect(pick({ label: 'Lesen' })).toEqual(['project'])
    expect(pick({ query: 'quellen' })).toEqual(['project'])
    expect(pick({ due: 'overdue' })).toEqual(['project'])
    expect(pick({ due: 'undated' })).toEqual(['exam'])
    expect(pick({})).toEqual(['exam', 'project'])
  })

  test('collects each label once for the filter list', () => {
    expect(labelsOf([task('a', { labels: ['b', 'Alt'] }), task('c', { labels: ['alt'] })])).toEqual(['Alt', 'b'])
  })
})

describe('board', () => {
  const tasks = [task('a', { position: 1 }), task('b', { position: 2, status: 'doing' }), task('c', { position: 3 })]

  test('shows one column per status in manual order', () => {
    const columns = boardColumns(buildTree(tasks))

    expect(ids(columns.open)).toEqual(['a', 'c'])
    expect(ids(columns.doing)).toEqual(['b'])
    expect(ids(columns.done)).toEqual([])
  })

  test('previews a move before the host confirms it', () => {
    const moved = applyMove(tasks, { id: 'c', status: 'doing', beforeId: 'b' })
    const columns = boardColumns(buildTree(moved))

    expect(ids(columns.doing)).toEqual(['c', 'b'])
    expect(tasks[2].status).toBe('open')
  })
})

describe('saved views', () => {
  test('keeps the filters and the layout in a collection config', () => {
    const filters = { query: ' Blatt ', course: 3, label: 'Klausur', due: 'week' as const }
    const config = viewConfig(filters, 'board')

    expect(config).toMatchObject({
      kind: 'tasks',
      view: 'board',
      course_id: 3,
      tag: 'Klausur',
      task_due: 'week',
      query: 'Blatt',
      max_percent: null,
    })
    expect(sameFilters(filtersFromConfig(config), filters)).toBe(true)
  })
})

describe('dueLabel', () => {
  test('names near days and the coming week, and dates everything else', () => {
    expect(dueLabel('2026-11-25', '2026-11-25', 'de-DE')).toEqual({ kind: 'today' })
    expect(dueLabel('2026-11-26', '2026-11-25', 'de-DE')).toEqual({ kind: 'tomorrow' })
    expect(dueLabel('2026-11-24', '2026-11-25', 'de-DE')).toEqual({ kind: 'yesterday' })
    expect(dueLabel('2026-11-30', '2026-11-25', 'de-DE')).toEqual({ kind: 'weekday', value: 'Montag' })
    expect(dueLabel('2026-12-24', '2026-11-25', 'de-DE')).toEqual({ kind: 'date', value: '24. Dez.' })
    expect(dueLabel('2027-01-05', '2026-11-25', 'de-DE')).toEqual({ kind: 'date', value: '5. Jan. 2027' })
  })
})

describe('nextStatus', () => {
  test('cycles through all three states', () => {
    expect(nextStatus('open')).toBe('doing')
    expect(nextStatus('doing')).toBe('done')
    expect(nextStatus('done')).toBe('open')
  })
})
