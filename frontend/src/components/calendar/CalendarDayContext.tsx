// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { localDate } from '@/api'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { calendarColour, type CalendarSegment } from '@/lib/calendarLayout'
import { splitAppointmentTitle } from '@/lib/timetable'

/** Beside the month: everything on the chosen day, in words. */
export function CalendarDayContext({
  day,
  segments,
  deadlines,
  editable,
  onEvent,
  onCreate,
  onShowDay,
}: {
  day: string
  segments: CalendarSegment[]
  /** The due dates of the day, already rendered. */
  deadlines: ReactNode[]
  editable: boolean
  onEvent: (event: CalendarSegment['event'], opener: HTMLElement) => void
  onCreate: () => void
  onShowDay: () => void
}) {
  const { t } = useT('calendarWorkspace')
  return (
    <aside className="calendar-day-context" aria-label={t('selectedDay')}>
      <span>{t('selectedDay')}</span>
      <h3>{localDate(`${day}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      {deadlines.length > 0 && <div className="calendar-context-deadlines">{deadlines}</div>}
      {segments.length > 0 && (
        <div className="calendar-context-events">
          {segments.map(({ event }) => {
            const details = splitAppointmentTitle(event.title)
            return (
              <button
                key={event.id}
                type="button"
                className={`calendar-context-event calendar-colour-${calendarColour(event.title)}`}
                onClick={(click) => onEvent(event, click.currentTarget)}
              >
                <time>{localDate(event.starts_at, { hour: '2-digit', minute: '2-digit' })}</time>
                <strong>{details.title}</strong>
                {details.location && <small>{details.location}</small>}
              </button>
            )
          })}
        </div>
      )}
      {!segments.length && !deadlines.length && <p>{t('dayEmpty')}</p>}
      <div className="calendar-context-actions">
        <Button size="sm" variant="outline" disabled={!editable} onClick={onCreate}>
          <Plus size={15} />
          {t('newOnDay')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onShowDay}>
          {t('openDay')}
        </Button>
      </div>
    </aside>
  )
}
