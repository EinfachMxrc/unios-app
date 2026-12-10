// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import { localDate } from '@/api'
import { useT } from '@/i18n/useT'
import { calendarBlockLines } from '@/lib/calendarBlockLayout'
import { calendarShift, type CalendarDraft, type CalendarEditMode } from '@/lib/calendarEditing'
import { calendarColour, type CalendarAppointment } from '@/lib/calendarLayout'
import { campusClock } from '@/lib/mensa'
import { splitAppointmentTitle, timetableDate, timetableState } from '@/lib/timetable'

/** One appointment: in the time grid it can be dragged and resized, by pointer and by keyboard. */
export function CalendarAppointmentBlock({
  event,
  style,
  date,
  resize = false,
  now,
  textScale,
  editable,
  busy,
  saving,
  dragging,
  onDrag,
  onOpen,
  onResizeClick,
  onKeyboardChange,
}: {
  event: CalendarAppointment
  style?: CSSProperties
  /** The column in the time grid; without it the block is a list entry. */
  date?: string
  resize?: boolean
  now: Date
  textScale: number
  editable: boolean
  busy: boolean
  saving: boolean
  dragging: boolean
  onDrag: (pointer: PointerEvent<HTMLElement>, date: string, event: CalendarAppointment, mode?: 'start' | 'end') => void
  onOpen: (event: CalendarAppointment, source: HTMLElement) => void
  onResizeClick: (event: CalendarAppointment, source: HTMLElement) => void
  /** A null draft means the wanted time does not exist. */
  onKeyboardChange: (draft: CalendarDraft | null, event: CalendarAppointment, source: HTMLButtonElement) => void
}) {
  const { t } = useT('deadlines')
  const details = splitAppointmentTitle(event.title)
  const state = timetableState(event, now)
  const times = `${localDate(event.starts_at, { hour: '2-digit', minute: '2-digit' })}${event.ends_at ? ` – ${localDate(event.ends_at, { hour: '2-digit', minute: '2-digit' })}` : ''}`
  const height = style?.height === undefined ? undefined : Number.parseFloat(String(style.height))
  const lines = calendarBlockLines(height, textScale)
  const status = [state === 'current' ? t('timetableNow') : '', event.adjusted ? t('calendarAdjusted') : '']
    .filter(Boolean)
    .join(' · ')
  const accessibleTitle = [details.title, times, details.location, status].filter(Boolean).join(' · ')

  function shift(key: KeyboardEvent<HTMLButtonElement>, days: number, minutes: number, mode: CalendarEditMode) {
    key.preventDefault()
    onKeyboardChange(calendarShift(event, days, minutes, mode), event, key.currentTarget)
  }

  function resizeHandle(mode: 'start' | 'end', column: string) {
    return (
      <button
        type="button"
        className={`calendar-resize is-${mode}`}
        aria-label={t(mode === 'start' ? 'calendarResizeStart' : 'calendarResizeEnd', { title: details.title })}
        onPointerDown={(pointer) => onDrag(pointer, column, event, mode)}
        onKeyDown={(key) => {
          if (!key.altKey || !editable || !['ArrowUp', 'ArrowDown'].includes(key.key)) return
          shift(key, 0, key.key === 'ArrowUp' ? -15 : 15, mode)
        }}
        onClick={(click) => onResizeClick(event, click.currentTarget)}
      />
    )
  }

  const campusDay = (value: Date) => campusClock(value, 'Europe/Berlin').day
  return (
    <article
      style={style}
      data-testid={`timetable-event-${event.id}`}
      data-lines={lines}
      data-compact={height !== undefined && height < 16 * textScale + 10 ? 'true' : undefined}
      aria-busy={saving}
      className={`calendar-appointment calendar-colour-${calendarColour(event.title)} is-${state}${date && event.revision && editable ? ' is-editable' : ''}${dragging ? ' is-dragging' : ''}${saving ? ' is-saving' : ''}`}
    >
      <button
        type="button"
        data-calendar-trigger
        disabled={busy}
        aria-label={accessibleTitle}
        title={accessibleTitle}
        onPointerDown={(pointer) => {
          if (date && event.revision) onDrag(pointer, date, event)
        }}
        onClick={(click) => onOpen(event, click.currentTarget)}
        onKeyDown={(key) => {
          if (
            !editable ||
            !event.revision ||
            !key.altKey ||
            !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key.key)
          )
            return
          shift(
            key,
            key.key === 'ArrowLeft' ? -1 : key.key === 'ArrowRight' ? 1 : 0,
            key.key === 'ArrowUp' ? -15 : key.key === 'ArrowDown' ? 15 : 0,
            key.shiftKey ? 'end' : 'move',
          )
        }}
      >
        <strong>{details.title}</strong>
        {lines >= 2 && <time>{times}</time>}
        {lines >= 3 && details.location && (
          <span className="calendar-location">{details.location.split(',')[0].trim()}</span>
        )}
        {lines >= 4 && status && <span className="calendar-current">{status}</span>}
      </button>
      {date && resize && event.revision && editable && (
        <>
          {campusDay(timetableDate(event.starts_at)) === date && resizeHandle('start', date)}
          {(!event.ends_at || campusDay(new Date(timetableDate(event.ends_at).getTime() - 1)) === date) &&
            resizeHandle('end', date)}
        </>
      )}
    </article>
  )
}
