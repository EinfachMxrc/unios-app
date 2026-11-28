// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from 'react'
import { localDate } from '@/api'
import { useT } from '@/i18n/useT'
import { calendarColour, calendarDisplayDays, calendarSegments, type CalendarAppointment } from '@/lib/calendarLayout'
import type { DeadlineItem } from '@/lib/deadlineList'
import { shiftMenuDay } from '@/lib/mensa'
import { splitAppointmentTitle, timetableState } from '@/lib/timetable'
import { CalendarDeadline } from './CalendarDeadline'

// Rows keep one height, so a full day shows two entries and a way to the rest.
const ENTRIES = 3

export function CalendarMonth({
  day,
  today,
  now,
  events,
  deadlines,
  compact,
  onDay,
  onShowDay,
  onCreate,
  onEvent,
  onDeadline,
}: {
  day: string
  today: string
  now: Date
  events: CalendarAppointment[]
  deadlines: Map<string, DeadlineItem[]>
  /** Narrow screens show marks instead of titles; the selected day is listed below. */
  compact: boolean
  onDay: (day: string) => void
  onShowDay: (day: string) => void
  onCreate: (day: string) => void
  onEvent: (event: CalendarAppointment, opener: HTMLElement) => void
  onDeadline: (item: DeadlineItem) => void
}) {
  const { t } = useT('calendarWorkspace')
  const grid = useRef<HTMLDivElement>(null)
  const focusDay = useRef(false)
  const days = calendarDisplayDays(day, 'month')
  const format = (date: string, options: Intl.DateTimeFormatOptions) => localDate(`${date}T12:00:00Z`, options)
  useEffect(() => {
    if (!focusDay.current) return
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus()
    focusDay.current = false
  }, [day])
  return (
    <div
      className={`calendar-month ${compact ? 'is-compact' : ''}`}
      ref={grid}
      role="group"
      aria-label={t('monthGrid')}
    >
      <div className="calendar-month-weekdays" aria-hidden="true">
        {days.slice(0, 7).map((date) => (
          <span key={date}>{format(date, { weekday: 'short' })}</span>
        ))}
      </div>
      <div className="calendar-month-grid">
        {days.map((date) => {
          const due = deadlines.get(date) ?? []
          const appointments = calendarSegments(events, date).map((segment) => segment.event)
          const total = due.length + appointments.length
          // Due dates come first: they are what must not be missed.
          const room = total > ENTRIES ? ENTRIES - 1 : ENTRIES
          const shownDue = due.slice(0, room)
          const shownAppointments = appointments.slice(0, room - shownDue.length)
          const rest = total - shownDue.length - shownAppointments.length
          return (
            <div
              key={date}
              className="calendar-month-day"
              data-month-day={date}
              data-outside={date.slice(0, 7) !== day.slice(0, 7) || undefined}
              data-today={date === today || undefined}
              data-selected={date === day || undefined}
              onClick={(click) => {
                if (click.target === click.currentTarget) onDay(date)
              }}
              onDoubleClick={(click) => {
                if (click.target === click.currentTarget) onCreate(date)
              }}
            >
              <button
                type="button"
                className="calendar-month-number"
                data-day={date}
                tabIndex={date === day ? 0 : -1}
                aria-pressed={date === day}
                aria-current={date === today ? 'date' : undefined}
                aria-label={format(date, { dateStyle: 'full' })}
                onClick={() => onDay(date)}
                onDoubleClick={() => onCreate(date)}
                onKeyDown={(key) => {
                  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[key.key]
                  if (offset === undefined) return
                  key.preventDefault()
                  focusDay.current = true
                  onDay(shiftMenuDay(date, offset))
                }}
              >
                {Number(date.slice(-2))}
              </button>
              {compact ? (
                <span className="calendar-month-marks" aria-hidden="true">
                  {due.length > 0 && <i data-kind="deadline" />}
                  {appointments.slice(0, 3).map((event) => (
                    <i key={event.id} className={`calendar-colour-${calendarColour(event.title)}`} />
                  ))}
                </span>
              ) : (
                <>
                  {shownDue.map((item) => (
                    <CalendarDeadline key={item.key} item={item} time={false} onOpen={() => onDeadline(item)} />
                  ))}
                  {shownAppointments.map((event) => {
                    const title = splitAppointmentTitle(event.title).title
                    const start = localDate(event.starts_at, { hour: '2-digit', minute: '2-digit' })
                    return (
                      <button
                        key={event.id}
                        type="button"
                        data-calendar-trigger
                        data-testid={`timetable-event-${event.id}`}
                        className={`calendar-month-event calendar-colour-${calendarColour(event.title)} is-${timetableState(event, now)}`}
                        title={`${start} · ${event.title}`}
                        onClick={(click) => onEvent(event, click.currentTarget)}
                      >
                        <time>{start}</time>
                        <span>{title}</span>
                      </button>
                    )
                  })}
                  {rest > 0 && (
                    <button
                      type="button"
                      className="calendar-month-more"
                      aria-label={t('moreEntries', {
                        count: rest,
                        date: format(date, { day: 'numeric', month: 'long' }),
                      })}
                      onClick={() => onShowDay(date)}
                    >
                      {t('moreShort', { count: rest })}
                    </button>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
