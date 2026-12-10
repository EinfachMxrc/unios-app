// SPDX-License-Identifier: AGPL-3.0-or-later
import { useWorkspaceState } from '@/lib/workspaceState'
import { useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, RefreshCw } from 'lucide-react'
import { activeIntlLocale, localDate, notifySyncCompleted, request, useApi } from '@/api'
import { useWritableHost } from '@/hooks/host'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import { campusClock } from '@/lib/mensa'
import { timetableState, timetableDate } from '@/lib/timetable'
import { calendarRange, calendarWeekStart, type CalendarAppointment as Appointment } from '@/lib/calendarLayout'
import { DEADLINE_OVERVIEW_PATH, peekTarget, type DeadlineOverview } from '@/lib/deadlineList'
import { useCalendarPreferences } from '@/lib/calendarPreferences'
import { queryClient } from '@/offlineCache'
import type { CalendarChange } from '@/hooks/useCalendarMutation'
import { TimetableCalendar } from './TimetableCalendar'
import { FormField } from './FormField'
import { Button } from './ui/button'
import { Failure } from './State'
import { TaskPeekDrawer, type PeekTarget } from './TaskPeekDrawer'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import './TimetablePanel.css'

type Status = {
  subscribed: boolean
  name: string
  keyring_available: boolean
  last_success_at: string | null
  last_error: string
  event_count: number
  session_link: boolean
  through: string | null
}
type Slot = { id: string; title: string; weekday: number; start_time: string; visible: boolean }
/** The calendar with the timetable subscription behind it; due dates are shown beside the appointments. */
export function TimetablePanel({ createRequest }: { createRequest?: string }) {
  const { t } = useT('deadlines')
  const { t: calendar } = useT('calendarWorkspace')
  const { t: quality } = useT('quality')
  const [urlError, setUrlError] = useState('')
  const {
    data: status,
    error: statusError,
    reload: reloadStatus,
  } = useApi<Status>('/api/timetable/status', { refetchInterval: 60_000 })
  const canWrite = useWritableHost()
  const { now, day: today } = useCampusDay()
  const [selectedDay, setDay] = useWorkspaceState('calendar:day', '')
  const day = selectedDay || today
  const { view: calendarView, setView: setCalendarView } = useCalendarPreferences()
  const range = calendarRange(day, calendarView)
  const eventsPath = `/api/timetable/events?day=${range.start}${range.days === 7 ? '' : `&days=${range.days}`}`
  const {
    data: events,
    error: eventsError,
    loading: eventsLoading,
    reload: reloadEvents,
  } = useApi<Appointment[]>(eventsPath, { refetchInterval: 60_000 })
  const deadlines = useApi<DeadlineOverview>(DEADLINE_OVERVIEW_PATH, { refetchInterval: 60_000 })
  const dueDates = useMemo(() => deadlines.data?.groups.flatMap((group) => group.items) ?? [], [deadlines.data])
  const [peek, setPeek] = useState<PeekTarget | null>(null)
  const [url, setUrl] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [confirmStop, setConfirmStop] = useState(false)
  const [showPast, setShowPast] = useWorkspaceState('calendar:past', false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [slotChoices, setSlotChoices] = useState<Record<string, boolean>>({})
  const {
    data: slots,
    error: slotsError,
    reload: reloadSlots,
  } = useApi<Slot[]>('/api/timetable/selection', {
    enabled: settingsOpen && !!status?.subscribed,
  })
  useEffect(() => {
    setSlotChoices((previous) => {
      const pending = Object.entries(previous).filter(
        ([id, visible]) => !slots?.some((slot) => slot.id === id && slot.visible === visible),
      )
      return pending.length === Object.keys(previous).length ? previous : Object.fromEntries(pending)
    })
  }, [slots])
  async function selectSlot(slot: Slot, visible: boolean) {
    setSlotChoices((previous) => ({ ...previous, [slot.id]: visible }))
    setBusy(true)
    setFailure('')
    try {
      await request('/api/timetable/selection', {
        method: 'PUT',
        body: JSON.stringify({ slot_id: slot.id, visible }),
      })
      reloadSlots()
      reloadEvents()
      notifySyncCompleted()
    } catch (cause) {
      setSlotChoices((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== slot.id)))
      setFailure(extractApiErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }
  async function change(action: 'subscribe' | 'sync' | 'stop') {
    if (action === 'subscribe') {
      try {
        const link = new URL(url.trim())
        if (link.protocol !== 'https:' || !link.hostname) throw new Error('INVALID_URL')
      } catch {
        setUrlError(quality('invalidCalendar'))
        return
      }
    }
    setUrlError('')
    setBusy(true)
    setFailure('')
    try {
      await request(action === 'stop' ? '/api/timetable/subscription' : `/api/timetable/${action}`, {
        method: action === 'stop' ? 'DELETE' : 'POST',
        ...(action === 'subscribe' ? { body: JSON.stringify({ url: url.trim(), name: t('timetableTitle') }) } : {}),
      })
      setUrl('')
      setEditing(false)
      setConfirmStop(false)
      reloadStatus()
      reloadEvents()
      notifySyncCompleted()
    } catch (cause) {
      setFailure(extractApiErrorMessage(cause))
      reloadStatus()
    } finally {
      setBusy(false)
    }
  }
  function calendarChanged(change: CalendarChange, id?: number) {
    queryClient.setQueryData<Appointment[]>(['api', eventsPath], (previous) => {
      const rows = (previous ?? []).filter((event) => event.id !== (change.event?.id ?? id))
      return change.event ? [...rows, change.event] : rows
    })
    reloadEvents()
    notifySyncCompleted()
  }
  const onToday = (event: Appointment) => campusClock(timetableDate(event.starts_at), 'Europe/Berlin').day === today
  const isPast = (event: Appointment) => onToday(event) && timetableState(event, now) === 'past'
  const hidden = (events ?? []).filter(isPast).length
  // A month is for looking back as well; only the day and week views set finished lessons aside.
  const everything = showPast || calendarView === 'month'
  const visible = (events ?? []).filter((event) => everything || !isPast(event))
  const connectionForm = (
    <form
      className="timetable-subscription"
      onSubmit={(event) => {
        event.preventDefault()
        void change('subscribe')
      }}
    >
      <FormField label={t('timetableUrl')} hint={t('timetablePrivate')} error={urlError} required>
        {(control) => (
          <input
            {...control}
            className="native-input"
            type="password"
            autoComplete="off"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value)
              setUrlError('')
            }}
            maxLength={8000}
            placeholder="https://…"
          />
        )}
      </FormField>
      <div className="timetable-actions">
        <Button type="submit" disabled={!canWrite || !status?.keyring_available || !url.trim() || busy}>
          {busy ? t('timetableLoading') : t('timetableSubscribe')}
        </Button>
        {editing && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEditing(false)
              setUrl('')
            }}
          >
            {t('timetableCancel')}
          </Button>
        )}
      </div>
    </form>
  )
  return (
    <section id="timetable" className="timetable-panel" aria-label={t('timetableTitle')}>
      <TimetableCalendar
        day={day}
        today={today}
        now={now}
        events={visible}
        loading={eventsLoading}
        view={calendarView}
        onView={setCalendarView}
        onDay={setDay}
        onToday={() => {
          setDay('')
          setShowPast(false)
        }}
        canWrite={canWrite}
        onChanged={calendarChanged}
        deadlines={dueDates}
        onDeadline={(item) => setPeek(peekTarget(item))}
        createRequest={createRequest}
        actions={
          status?.subscribed ? (
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={!canWrite || busy}
              aria-label={busy ? t('timetableLoading') : t('timetableRefresh')}
              title={t('timetableRefresh')}
              onClick={() => void change('sync')}
            >
              <RefreshCw size={15} className={busy ? 'calendar-saving-icon' : undefined} />
            </Button>
          ) : undefined
        }
      />
      {(failure || status?.last_error || statusError || eventsError) && (
        <Failure message={failure || status?.last_error || statusError || eventsError || ''} />
      )}
      {(deadlines.error ?? deadlines.refreshError) && (
        <p className="calendar-note" role="status">
          {calendar('deadlinesUnavailable')}
        </p>
      )}
      <div className="calendar-below">
        {!!hidden && calendarView !== 'month' && calendarWeekStart(day) === calendarWeekStart(today) && (
          <label className="timetable-show-past">
            <input type="checkbox" checked={showPast} onChange={(event) => setShowPast(event.target.checked)} />
            {t('timetableShowPast', { count: hidden })}
          </label>
        )}
        {status && !status.subscribed && (
          <details className="calendar-extra timetable-settings">
            <summary>{t('calendarAddSubscription')}</summary>
            <p className="muted-text">{t('timetableIntro')}</p>
            {connectionForm}
          </details>
        )}
        {status?.subscribed && (
          <details
            className="calendar-extra timetable-settings"
            onToggle={(event) => {
              if (event.target === event.currentTarget) setSettingsOpen(event.currentTarget.open)
            }}
          >
            <summary>{t('timetableSettings')}</summary>
            {status.last_success_at && (
              <p className="row-subtitle">{quality('lastChecked', { date: localDate(status.last_success_at) })}</p>
            )}
            {!!slots?.length && (
              <div className="timetable-selection">
                <h3>{t('timetableSelection')}</h3>
                <p className="row-subtitle">{t('timetableSelectionHint')}</p>
                {[...new Set(slots.map((slot) => slot.title))].map((title) => (
                  <details key={title}>
                    <summary>{title}</summary>
                    {slots
                      .filter((slot) => slot.title === title)
                      .map((slot) => (
                        <label key={slot.id}>
                          <input
                            type="checkbox"
                            checked={slotChoices[slot.id] ?? slot.visible}
                            disabled={!canWrite || busy}
                            onChange={(event) => void selectSlot(slot, event.target.checked)}
                          />
                          {new Intl.DateTimeFormat(activeIntlLocale(), { weekday: 'long', timeZone: 'UTC' }).format(
                            new Date(Date.UTC(2024, 0, 1 + slot.weekday)),
                          )}{' '}
                          · {slot.start_time}
                        </label>
                      ))}
                  </details>
                ))}
              </div>
            )}
            {slotsError && <Failure message={slotsError} />}
            {status.session_link && <p className="row-subtitle">{t('timetableSessionNotice')}</p>}
            <Button
              variant="outline"
              onClick={() => {
                setEditing(!editing)
                setFailure('')
              }}
            >
              {t('timetableChange')}
            </Button>
            {editing && connectionForm}
            <div className="timetable-stop">
              {confirmStop ? (
                <div className="timetable-actions">
                  <p>{t('timetableStopHint')}</p>
                  <Button variant="outline" disabled={!canWrite || busy} onClick={() => void change('stop')}>
                    {t('timetableStopConfirm')}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmStop(false)}>
                    {t('timetableCancel')}
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" disabled={!canWrite || busy} onClick={() => setConfirmStop(true)}>
                  {t('timetableStop')}
                </Button>
              )}
            </div>
          </details>
        )}
        {status && !status.keyring_available && <p>{t('timetableKeyring')}</p>}
        <Button asChild variant="ghost" size="sm" className="calendar-export">
          <a href="/calendar.ics">
            <ArrowDownToLine size={15} /> {calendar('subscribeIcal')}
          </a>
        </Button>
      </div>
      {peek && <TaskPeekDrawer target={peek} onClose={() => setPeek(null)} />}
    </section>
  )
}
