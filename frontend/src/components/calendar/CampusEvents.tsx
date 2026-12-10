// SPDX-License-Identifier: AGPL-3.0-or-later
import { CalendarDays } from 'lucide-react'
import { localDate, useApi } from '@/api'
import { Empty, Failure, ListRows } from '@/components/State'
import { useT } from '@/i18n/useT'
import { splitEvents } from '@/lib/deadlineOverview'
import type { DeadlinesResponse } from '@/types'

type Event = DeadlinesResponse['events'][number]

/** University events from Moodle and the campus portal; they are read-only and not part of the timetable. */
export function CampusEvents() {
  const { t } = useT('deadlines')
  const { t: calendar } = useT('calendarWorkspace')
  const { data, error, reload } = useApi<DeadlinesResponse>('/api/deadlines')
  const { upcoming, past } = splitEvents(data?.events ?? [], Date.now())
  const row = (item: Event) => (
    <div className="data-row" key={item.id}>
      <span className="row-date">{localDate(item.starts_at, { day: '2-digit', month: 'short' })}</span>
      <div>
        <p>{item.title}</p>
        <span className="row-subtitle">{localDate(item.starts_at)}</span>
      </div>
    </div>
  )
  return (
    <details className="calendar-extra">
      <summary>
        {calendar('campusEvents')}
        {upcoming.length > 0 && <span>{upcoming.length}</span>}
      </summary>
      {error && <Failure message={error} retry={reload} />}
      {upcoming.length ? (
        <ListRows>{upcoming.slice(0, 8).map(row)}</ListRows>
      ) : (
        <Empty icon={CalendarDays} title={t('noUpcomingEventsTitle')} text={t('noEventsText')} />
      )}
      {past.length > 0 && (
        <details className="past-events">
          <summary>{t('pastEventsSummary', { count: past.length })}</summary>
          <ListRows>{past.slice(0, 20).map(row)}</ListRows>
        </details>
      )}
    </details>
  )
}
