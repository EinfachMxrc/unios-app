// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { activeIntlLocale } from '@/api'
import { useT } from '@/i18n/useT'
import { calendarDisplayDays, CALENDAR_VIEWS, type CalendarView } from '@/lib/calendarLayout'
import { isoWeek } from '@/lib/isoWeek'

const noon = (day: string) => new Date(`${day}T12:00:00Z`)

/** One line that says where you are: the period, its calendar week and how to move. */
export function CalendarToolbar({
  day,
  view,
  onView,
  onStep,
  onToday,
  children,
}: {
  day: string
  view: CalendarView
  onView: (view: CalendarView) => void
  onStep: (direction: 1 | -1) => void
  onToday: () => void
  /** Actions at the end of the line. */
  children: ReactNode
}) {
  const { t } = useT('deadlines')
  const { t: calendar } = useT('calendarWorkspace')
  const days = calendarDisplayDays(day, view)
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(activeIntlLocale(), { ...options, timeZone: 'UTC' })
  let range: string
  let week: string
  if (view === 'month') {
    const month = `${day.slice(0, 7)}-01`
    const last = new Date(Date.UTC(noon(month).getUTCFullYear(), noon(month).getUTCMonth() + 1, 0, 12))
    range = format({ month: 'long', year: 'numeric' }).format(noon(day))
    week = calendar('weekSpan', { from: isoWeek(month), to: isoWeek(last.toISOString().slice(0, 10)) })
  } else {
    const full = format({ day: 'numeric', month: 'long', year: 'numeric' })
    range =
      view === 'day'
        ? format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(noon(day))
        : full.formatRange(noon(days[0]), noon(days[days.length - 1]))
    week = calendar('weekNumber', { week: isoWeek(day) })
  }
  const labels: Record<CalendarView, string> = {
    day: t('calendarDay'),
    workweek: calendar('workweek'),
    week: t('calendarWeek'),
    month: calendar('month'),
  }
  const previous = view === 'day' ? t('previousDay') : view === 'month' ? calendar('previousMonth') : t('previousWeek')
  const next = view === 'day' ? t('nextDay') : view === 'month' ? calendar('nextMonth') : t('nextWeek')
  return (
    <div className="calendar-toolbar">
      <div className="calendar-toolbar-nav">
        <button
          type="button"
          className="calendar-today"
          aria-keyshortcuts="T"
          title={calendar('todayKey')}
          onClick={onToday}
        >
          {t('timetableToday')}
        </button>
        <button type="button" aria-label={previous} aria-keyshortcuts="ArrowLeft" onClick={() => onStep(-1)}>
          <ChevronLeft size={17} />
        </button>
        <button type="button" aria-label={next} aria-keyshortcuts="ArrowRight" onClick={() => onStep(1)}>
          <ChevronRight size={17} />
        </button>
      </div>
      <p className="calendar-toolbar-range" aria-live="polite">
        <strong>{range}</strong>
        <span>{week}</span>
      </p>
      <div className="calendar-view-switch" role="group" aria-label={t('calendarViewLabel')}>
        {CALENDAR_VIEWS.map((key, index) => (
          <button
            type="button"
            key={key}
            aria-pressed={key === view}
            aria-keyshortcuts={String(index + 1)}
            title={calendar('viewKeys', { key: index + 1 })}
            onClick={() => onView(key)}
          >
            {labels[key]}
          </button>
        ))}
      </div>
      <div className="calendar-toolbar-actions">{children}</div>
    </div>
  )
}
