// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest'
import { dayLines, deadlinesWithinWeek } from './dayLines'

const quiet = { dueTasks: 0, deadlines: 0, sessions: 0, dueCards: 0 }

it('lists what is waiting, tasks first, each with the list it opens', () => {
  const lines = dayLines({ dueTasks: 3, deadlines: 2, sessions: 1, dueCards: 12, subscribed: true })
  expect(lines.map((line) => [line.key, line.count, line.to])).toEqual([
    ['dayDueTasks', 3, '/deadlines#tasks'],
    ['dayDeadlines', 2, '/deadlines'],
    ['daySessions', 1, '/deadlines#timetable'],
    ['dayCards', 12, '/study'],
  ])
})

it('says that nothing is due, or asks for the timetable, only when that is known', () => {
  expect(dayLines({ ...quiet, subscribed: true }).map((line) => line.key)).toEqual(['dayNothing'])
  expect(dayLines({ ...quiet, subscribed: false }).map((line) => line.key)).toEqual(['dayNoTimetable'])
  expect(dayLines({ ...quiet, subscribed: null })).toEqual([])
})

it('counts deadlines of the coming seven days, reading server times as UTC', () => {
  const now = new Date('2026-11-29T12:00:00Z')
  const due = ['2026-11-29T11:59:00', '2026-11-29T12:00:00', '2026-12-06T12:00:00Z', '2026-12-06T12:01:00', 'kaputt']
  expect(
    deadlinesWithinWeek(
      due.map((due_at) => ({ due_at })),
      now,
    ),
  ).toBe(2)
})
