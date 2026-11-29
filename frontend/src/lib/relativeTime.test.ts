// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { expect, it } from 'vitest'
import { relativeTime } from './relativeTime'

const now = Date.parse('2026-10-15T12:00:00Z')

it.each([
  ['2026-10-15T11:59:30', 'jetzt'],
  ['2026-10-15T11:55:00', 'vor 5 Min.'],
  ['2026-10-15T09:00:00', 'vor 3 Std.'],
  ['2026-10-14T10:00:00', 'gestern'],
])('reads %s as %s', (value, expected) => {
  // Stored timestamps carry no offset and count as UTC.
  expect(relativeTime(value, now)).toBe(expected)
})

it('shows the date from a week on and for unreadable values', () => {
  expect(relativeTime('2026-10-01T12:00:00', now)).toBe('01.10.2026')
  expect(relativeTime('kein Datum', now)).not.toMatch(/vor/)
})
