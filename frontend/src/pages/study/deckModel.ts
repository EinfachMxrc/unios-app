// SPDX-License-Identifier: AGPL-3.0-or-later

import type { components } from '@/generated/api'
import type { TypedT } from '@/i18n/useT'
import { studyCountTotal } from '@/studyTypes'

export type DeckSummary = components['schemas']['DeckSummary']
export type DeckSummaries = components['schemas']['DeckSummariesResponse']

export const DECKS_PATH = '/api/anki/study/decks'
/** Anki always keeps this deck, even when nobody uses it. */
const DEFAULT_DECK_ID = 1

const deckParts = (name: string) => name.replace(/^Uni::/, '').split('::')
export const deckTitle = (name: string) => deckParts(name).join(' › ')
export const deckLeaf = (name: string) => deckParts(name).at(-1) ?? name
export const deckParents = (name: string) => deckParts(name).slice(0, -1).join(' › ')
export const sessionHref = (name: string, query = '') => `/study/session/${encodeURIComponent(name)}${query}`
export const deckHref = (name: string) => `/study/deck/${encodeURIComponent(name)}`
export const isSubdeck = (name: string, parent: string) => name.startsWith(`${parent}::`)

/** Anki's native deck search includes subdecks; literal wildcards must be escaped.
 * https://docs.ankiweb.net/manual/searching */
export const deckSearch = (name: string) => `deck:"${name.replace(/[\\"*_]/g, '\\$&')}"`
export const cardsPath = (query: string) => `/api/anki/study/cards${query ? `?q=${encodeURIComponent(query)}` : ''}`

/** Decks with their own cards, plus freshly created empty ones that can be written into. */
export function visibleDecks(decks: DeckSummary[]): DeckSummary[] {
  return decks.filter(
    (deck) =>
      deck.cards > 0 ||
      (deck.scope_cards === 0 &&
        deck.deck_id !== DEFAULT_DECK_ID &&
        !decks.some((other) => isSubdeck(other.name, deck.name))),
  )
}

/** Ready decks lead with the nearest exam, then the largest pile; finished ones read by name. */
export function groupDecks(decks: DeckSummary[]): { ready: DeckSummary[]; done: DeckSummary[] } {
  const examTime = (deck: DeckSummary) => (deck.exam ? Date.parse(deck.exam.exam_at) : Number.MAX_SAFE_INTEGER)
  const ready = decks
    .filter((deck) => studyCountTotal(deck.counts) > 0)
    .sort(
      (a, b) =>
        examTime(a) - examTime(b) ||
        studyCountTotal(b.counts) - studyCountTotal(a.counts) ||
        a.name.localeCompare(b.name),
    )
  const done = decks.filter((deck) => studyCountTotal(deck.counts) === 0).sort((a, b) => a.name.localeCompare(b.name))
  return { ready, done }
}

/** Whole calendar days in local time, so "tomorrow" never depends on the clock time. */
export function daysUntil(value: string, now = new Date()): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((day(new Date(value)) - day(now)) / 86_400_000)
}

type IntervalUnit = 'soon' | 'minutes' | 'hours' | 'days' | 'months' | 'years'

export function intervalParts(seconds: number): { unit: IntervalUnit; value: number } {
  if (seconds < 60) return { unit: 'soon', value: 1 }
  if (seconds < 3_600) return { unit: 'minutes', value: Math.round(seconds / 60) }
  if (seconds < 86_400) return { unit: 'hours', value: Math.round(seconds / 3_600) }
  const days = seconds / 86_400
  if (days < 30) return { unit: 'days', value: Math.round(days) }
  if (days < 365) return { unit: 'months', value: Math.round((days / 30.4) * 10) / 10 }
  return { unit: 'years', value: Math.round((days / 365) * 10) / 10 }
}

export function formatInterval(seconds: number, t: TypedT<'study'>, locale?: string): string {
  const { unit, value } = intervalParts(seconds)
  return t(`interval.${unit}`, { count: value, value: new Intl.NumberFormat(locale).format(value) })
}

export const secondsUntil = (value: string, now = Date.now()) => Math.max(0, (Date.parse(value) - now) / 1000)
