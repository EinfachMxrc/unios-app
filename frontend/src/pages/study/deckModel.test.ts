// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest'
import { daysUntil, deckSearch, groupDecks, intervalParts, visibleDecks, type DeckSummary } from './deckModel'

const deck = (deck_id: number, name: string, fields: Partial<DeckSummary> = {}): DeckSummary => ({
  deck_id,
  name,
  cards: 1,
  scope_cards: 1,
  counts: { new: 0, learning: 0, review: 0 },
  reviewed_today: 0,
  next_due: null,
  filtered: false,
  course: null,
  exam: null,
  ...fields,
})

it('hides empty containers and the unused default deck but keeps a freshly created deck', () => {
  const shown = visibleDecks([
    deck(1, 'Default', { cards: 0, scope_cards: 0 }),
    deck(2, 'Uni', { cards: 0, scope_cards: 3 }),
    deck(3, 'Uni::A', { cards: 3, scope_cards: 3 }),
    deck(4, 'Neu', { cards: 0, scope_cards: 0 }),
    deck(5, 'Leer', { cards: 0, scope_cards: 0 }),
    deck(6, 'Leer::Kind', { cards: 0, scope_cards: 0 }),
  ])
  expect(shown.map((item) => item.name)).toEqual(['Uni::A', 'Neu', 'Leer::Kind'])
})

it('keeps the default deck once it holds cards', () => {
  expect(visibleDecks([deck(1, 'Default')])).toHaveLength(1)
})

it('puts the nearest exam first, then the biggest pile, and lists finished decks by name', () => {
  const exam = (id: number, exam_at: string) => ({ id, title: 'Klausur', exam_at })
  const { ready, done } = groupDecks([
    deck(2, 'Klein', { counts: { new: 1, learning: 0, review: 0 } }),
    deck(3, 'Gross', { counts: { new: 0, learning: 0, review: 9 } }),
    deck(4, 'Spaet', { counts: { new: 1, learning: 0, review: 0 }, exam: exam(1, '2027-02-01T08:00:00Z') }),
    deck(5, 'Bald', { counts: { new: 1, learning: 0, review: 0 }, exam: exam(2, '2027-01-10T08:00:00Z') }),
    deck(6, 'Zebra'),
    deck(7, 'Anton'),
  ])
  expect(ready.map((item) => item.name)).toEqual(['Bald', 'Spaet', 'Gross', 'Klein'])
  expect(done.map((item) => item.name)).toEqual(['Anton', 'Zebra'])
})

it.each([
  [30, 'soon', 1],
  [600, 'minutes', 10],
  [7_200, 'hours', 2],
  [86_400, 'days', 1],
  [86_400 * 45, 'months', 1.5],
  [86_400 * 730, 'years', 2],
])('describes %i seconds in one readable unit', (seconds, unit, value) => {
  expect(intervalParts(seconds)).toEqual({ unit, value })
})

it('counts exam days by calendar day rather than by elapsed hours', () => {
  const now = new Date(2026, 10, 25, 23, 30)
  expect(daysUntil(new Date(2026, 10, 25, 23, 59).toISOString(), now)).toBe(0)
  expect(daysUntil(new Date(2026, 10, 26, 0, 15).toISOString(), now)).toBe(1)
})

it('escapes literal wildcard characters in a deck search', () => {
  expect(deckSearch('A_*"\\')).toBe('deck:"A\\_\\*\\"\\\\"')
})
