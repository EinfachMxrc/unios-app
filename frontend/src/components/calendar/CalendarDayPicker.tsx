// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, type CSSProperties } from 'react'
import { localDate } from '@/api'
import { useT } from '@/i18n/useT'

/** The days of the week as buttons: the column heads of the week grid and the day chooser elsewhere. */
export function CalendarDayPicker({
  days,
  day,
  today,
  marked,
  onDay,
}: {
  days: string[]
  day: string
  today: string
  marked: (date: string) => boolean
  onDay: (day: string) => void
}) {
  const { t } = useT('deadlines')
  const picker = useRef<HTMLDivElement>(null)
  const focusDay = useRef(false)
  useEffect(() => {
    if (!focusDay.current) return
    picker.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus()
    focusDay.current = false
  }, [day])
  const format = (date: string, options: Intl.DateTimeFormatOptions) => localDate(`${date}T12:00:00Z`, options)
  return (
    <div
      className="calendar-day-picker"
      style={{ '--calendar-picker-days': days.length } as CSSProperties}
      ref={picker}
      role="group"
      aria-label={t('calendarSelectDay')}
    >
      {days.map((date) => (
        <button
          key={date}
          type="button"
          data-day={date}
          aria-pressed={date === day}
          aria-label={`${format(date, { weekday: 'short' })} ${Number(date.slice(-2))} · ${format(date, { dateStyle: 'full' })}`}
          aria-current={date === today ? 'date' : undefined}
          onClick={() => onDay(date)}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const index = days.indexOf(date)
            const next =
              event.key === 'Home'
                ? days[0]
                : event.key === 'End'
                  ? days[days.length - 1]
                  : days[Math.max(0, Math.min(days.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)))]
            focusDay.current = true
            onDay(next)
            event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus()
          }}
        >
          <span>{format(date, { weekday: 'short' })}</span> <b>{Number(date.slice(-2))}</b>
          <i className={marked(date) ? 'has-events' : ''} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
