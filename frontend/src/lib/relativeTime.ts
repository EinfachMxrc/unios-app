// SPDX-License-Identifier: AGPL-3.0-or-later

import { activeIntlLocale, dateFromApi, localDate } from '@/api'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** Older entries read better as a date than as "27 days ago". */
const RELATIVE_DAYS = 7

/** "5 min. ago", "yesterday", and from a week on the plain date. */
export function relativeTime(value: string, now = Date.now()): string {
  const date = dateFromApi(value)
  const age = now - date.getTime()
  if (Number.isNaN(age) || age >= RELATIVE_DAYS * DAY)
    return localDate(value, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const format = new Intl.RelativeTimeFormat(activeIntlLocale(), { numeric: 'auto', style: 'short' })
  if (age < MINUTE) return format.format(0, 'second')
  if (age < HOUR) return format.format(-Math.floor(age / MINUTE), 'minute')
  if (age < DAY) return format.format(-Math.floor(age / HOUR), 'hour')
  return format.format(-Math.floor(age / DAY), 'day')
}

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

/** "vor 3 Tagen", "gestern", "jetzt": how long ago (or until) a moment is. */
export function relativeDuration(moment: Date, now: Date, locale: string): string {
  const seconds = (moment.getTime() - now.getTime()) / 1000
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const step = STEPS.find(([, size]) => Math.abs(seconds) >= size)
  return step ? format.format(Math.trunc(seconds / step[1]), step[0]) : format.format(0, 'second')
}
