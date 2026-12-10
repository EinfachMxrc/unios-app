// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from 'vitest'
import { deckLabel, timeline, type Exam } from './exams'

const exam = (id: number, days: number | null, extra: Partial<Exam> = {}) =>
  ({ id, days_until: days, course_id: 1, archived_at: null, ...extra }) as Exam

const ids = (exams: Exam[]) => exams.map((item) => item.id)

test('splits the server order around today; today itself still lies ahead', () => {
  const groups = timeline([
    exam(1, -3),
    exam(2, 0),
    exam(3, 5),
    exam(4, null),
    exam(5, 2, { archived_at: '2026-10-01T00:00:00Z' }),
  ])

  expect([ids(groups.past), ids(groups.ahead), ids(groups.undated), ids(groups.archived)]).toEqual([
    [1],
    [2, 3],
    [4],
    [5],
  ])
})

test('filters by course', () => {
  const groups = timeline([exam(1, 3), exam(2, 4, { course_id: 2 })], 2)

  expect(ids(groups.ahead)).toEqual([2])
})

test('shows deck names without the import prefix', () => {
  expect(deckLabel('Uni::Analysis::Reihen')).toBe('Analysis › Reihen')
  expect(deckLabel('Eigener Stapel')).toBe('Eigener Stapel')
})
