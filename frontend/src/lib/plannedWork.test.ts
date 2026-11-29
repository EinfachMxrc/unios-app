// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest'
import { nextAccepted } from './plannedWork'

const now = Date.parse('2026-10-10T12:00:00Z')
const item = (id: number, day: number, status = 'accepted') => ({
  id,
  status,
  at: `2026-10-${String(day).padStart(2, '0')}T12:00:00Z`,
})
const pick = (items: ReturnType<typeof item>[]) => nextAccepted(items, (value) => value.at, now)?.id

it('prefers the soonest upcoming accepted item', () => {
  expect(pick([item(1, 20), item(2, 12), item(3, 9), item(4, 11, 'proposed')])).toBe(2)
})

it('falls back to the most recent past item', () => {
  expect(pick([item(1, 2), item(2, 8)])).toBe(2)
})

it('finds nothing without an accepted item', () => {
  expect(pick([item(1, 20, 'proposed')])).toBeUndefined()
})
