// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from 'vitest'
import { boardColumns, buildTree, type Task } from '@/lib/tasks'
import { keyboardTarget } from './TaskBoard'

function task(id: string, position: number, status: Task['status'] = 'open'): Task {
  return {
    id,
    title: id,
    notes: '',
    status,
    due_on: null,
    course_id: null,
    course_name: null,
    parent_id: null,
    position,
    labels: [],
    subtask_total: 0,
    subtask_done: 0,
    revision: 1,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    completed_at: null,
  }
}

describe('keyboardTarget', () => {
  const tasks = [task('a', 1), task('b', 2), task('c', 3), task('d', 4, 'done')]
  const columns = boardColumns(buildTree(tasks))
  const target = (id: string, key: string) =>
    keyboardTarget(
      columns,
      tasks.find((item) => item.id === id)!,
      key,
    )

  test('moves a card up and down within its column', () => {
    expect(target('b', 'ArrowUp')).toEqual({ status: 'open', beforeId: 'a' })
    expect(target('a', 'ArrowDown')).toEqual({ status: 'open', beforeId: 'c' })
    expect(target('b', 'ArrowDown')).toEqual({ status: 'open', beforeId: null })
  })

  test('moves a card to the neighbouring status', () => {
    expect(target('a', 'ArrowRight')).toEqual({ status: 'doing', beforeId: null })
    expect(target('d', 'ArrowLeft')).toEqual({ status: 'doing', beforeId: null })
  })

  test('stays put at the edges', () => {
    expect(target('a', 'ArrowUp')).toBeNull()
    expect(target('c', 'ArrowDown')).toBeNull()
    expect(target('a', 'ArrowLeft')).toBeNull()
    expect(target('d', 'ArrowRight')).toBeNull()
  })
})
