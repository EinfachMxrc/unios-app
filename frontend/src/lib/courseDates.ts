// SPDX-License-Identifier: AGPL-3.0-or-later
import { activeIntlLocale, dateFromApi, localDate } from '@/api'

const DAY = 86_400_000
const startOfDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())

/** Calendar days from today to the given moment in the reader's time zone; negative once it has passed. */
export function daysUntil(value: string, now: Date = new Date()): number {
  return Math.round((startOfDay(dateFromApi(value)) - startOfDay(now)) / DAY)
}

/** "heute", "morgen", "in 12 Tagen", "vor 2 Tagen". */
export function relativeDay(value: string, now: Date = new Date()): string {
  return new Intl.RelativeTimeFormat(activeIntlLocale(), { numeric: 'auto' }).format(daysUntil(value, now), 'day')
}

export function dayAndTime(value: string): string {
  return localDate(value, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function dayOnly(value: string): string {
  return localDate(value, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
}
