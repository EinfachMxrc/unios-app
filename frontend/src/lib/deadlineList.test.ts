// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it } from 'vitest'
import { peekTarget, remaining } from './deadlineList'

// Wednesday, 25 November 2026, 12:00 in campus time.
const now = new Date('2026-11-25T11:00:00Z')

it('counts whole campus days in both directions', () => {
  expect(remaining('2026-11-22T11:00:00Z', now)).toEqual({ key: 'daysOver', count: 3, tone: 'over' })
  expect(remaining('2026-11-25T08:00:00Z', now)).toEqual({ key: 'overToday', count: 0, tone: 'over' })
  expect(remaining('2026-11-25T22:30:00Z', now)).toEqual({ key: 'dueToday', count: 0, tone: 'today' })
  expect(remaining('2026-11-25T23:30:00Z', now)).toEqual({ key: 'tomorrow', count: 1, tone: 'soon' })
  expect(remaining('2026-11-30T09:00:00Z', now)).toEqual({ key: 'inDays', count: 5, tone: 'calm' })
  expect(remaining(null, now).key).toBe('noDate')
})

it('reads stored times without an offset as UTC and survives the clock change', () => {
  expect(remaining('2026-11-25T23:30:00', now).key).toBe('tomorrow')
  expect(remaining('2027-03-29T10:00:00Z', new Date('2027-03-27T23:30:00Z'))).toEqual({
    key: 'tomorrow',
    count: 1,
    tone: 'soon',
  })
})

it('opens an assignment as an assignment and remembers its deadline', () => {
  expect(peekTarget({ assignment_id: 7, deadline_id: 9 })).toEqual({ kind: 'assignment', id: 7, deadlineId: 9 })
  expect(peekTarget({ assignment_id: null, deadline_id: 9 })).toEqual({ kind: 'deadline', id: 9, deadlineId: 9 })
  expect(peekTarget({ assignment_id: 7, deadline_id: null })).toEqual({
    kind: 'assignment',
    id: 7,
    deadlineId: undefined,
  })
})
