// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Dialog } from 'radix-ui'
import { Plus, X, Undo2, Loader2, Check, Maximize2, Minimize2 } from 'lucide-react'
import { localDate } from '@/api'
import { useAccessibility } from '@/accessibility'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useT } from '@/i18n/useT'
import { campusClock, shiftMenuDay } from '@/lib/mensa'
import {
  calendarDisplayDays,
  calendarFitHourPx,
  calendarHours,
  calendarSegments,
  calendarStep,
  calendarWeekStart,
  type CalendarAppointment,
  type CalendarView,
} from '@/lib/calendarLayout'
import { useCalendarPreferences } from '@/lib/calendarPreferences'
import { splitAppointmentTitle, timetableDate } from '@/lib/timetable'
import { calendarSlot, type CalendarDraft } from '@/lib/calendarEditing'
import { useCalendarGesture } from '@/hooks/useCalendarGesture'
import { useCalendarMutation, type CalendarChange } from '@/hooks/useCalendarMutation'
import { useCalendarShortcuts } from '@/hooks/useCalendarShortcuts'
import type { DeadlineItem } from '@/lib/deadlineList'
import { CalendarSidebar } from './CalendarSidebar'
import { CalendarAppointmentBlock } from './calendar/CalendarAppointmentBlock'
import { CalendarDayContext } from './calendar/CalendarDayContext'
import { CalendarDayPicker } from './calendar/CalendarDayPicker'
import { CalendarDeadline } from './calendar/CalendarDeadline'
import { CalendarEventDialog, type CalendarEditor } from './calendar/CalendarEventDialog'
import { CalendarMonth } from './calendar/CalendarMonth'
import { CalendarToolbar } from './calendar/CalendarToolbar'
import { CalendarZoom } from './calendar/CalendarZoom'
import { Button } from './ui/button'
import { Empty, Loading } from './State'
import './Calendar.css'
import './CalendarWorkspace.css'

type Props = {
  day: string
  today: string
  now: Date
  events: CalendarAppointment[]
  loading: boolean
  view: CalendarView
  onView: (view: CalendarView) => void
  onDay: (day: string) => void
  onToday: () => void
  canWrite: boolean
  onChanged: (change: CalendarChange, id?: number) => void
  /** Due dates shown beside the appointments. */
  deadlines: DeadlineItem[]
  onDeadline: (item: DeadlineItem) => void
  /** A new value asks for the form of a new appointment, e.g. from the command palette. */
  createRequest?: string
  actions?: ReactNode
}

export function TimetableCalendar({
  day,
  today,
  now,
  events,
  loading,
  view,
  onView,
  onDay,
  onToday,
  canWrite,
  onChanged,
  deadlines,
  onDeadline,
  createRequest,
  actions,
}: Props) {
  const { t } = useT('deadlines')
  const { t: workspace } = useT('calendarWorkspace')
  const mobile = useMediaQuery('(max-width: 700px)')
  const showSidebar = useMediaQuery('(min-width: 1101px)')
  const { scale } = useAccessibility()
  const rootFont = getComputedStyle(document.documentElement).fontSize
  const textScale = rootFont.endsWith('px') ? Number.parseFloat(rootFont) / 16 : scale / 100
  const [selected, setSelected] = useState<CalendarAppointment | null>(null)
  const [editor, setEditor] = useState<CalendarEditor | null>(null)
  const [gestureError, setGestureError] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [hiddenCourses, setHiddenCourses] = useState<Set<string>>(() => new Set())
  const visibleEvents = showSidebar
    ? events.filter((event) => !hiddenCourses.has(splitAppointmentTitle(event.title).title))
    : events
  const { hourPx: manualHourPx, fit, setHourPx, setFit } = useCalendarPreferences()
  const mutation = useCalendarMutation(onChanged)
  const scroll = useRef<HTMLDivElement>(null)
  const [scrollArea, setScrollArea] = useState<HTMLDivElement | null>(null)
  const attachScroll = useCallback((node: HTMLDivElement | null) => {
    scroll.current = node
    setScrollArea(node)
  }, [])
  const body = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement>(null)
  const newButton = useRef<HTMLButtonElement>(null)
  const [gridHeight, setGridHeight] = useState(500)
  const [visibleMinutes, setVisibleMinutes] = useState({ start: 480, end: 1080 })
  const [lockedGeometry, setLockedGeometry] = useState<{ height: number; hour: number } | null>(null)
  const start = calendarWeekStart(day)
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => shiftMenuDay(start, index)), [start])
  const month = view === 'month'
  // The columns of the time grid; a month has none.
  const displayDays = useMemo(() => (view === 'month' ? [] : calendarDisplayDays(day, view)), [view, day])
  const pickerDays = view === 'workweek' && !mobile ? displayDays : days
  const deadlineDays = useMemo(() => {
    const result = new Map<string, DeadlineItem[]>()
    for (const item of deadlines) {
      if (!item.due_at) continue
      const date = campusClock(timetableDate(item.due_at), 'Europe/Berlin').day
      result.set(date, [...(result.get(date) ?? []), item])
    }
    for (const items of result.values()) items.sort((a, b) => a.due_at!.localeCompare(b.due_at!))
    return result
  }, [deadlines])
  const weekendCount = new Set(
    days.slice(5).flatMap((date) => calendarSegments(visibleEvents, date).map((segment) => segment.event.id)),
  ).size
  const weekendSelected = view === 'workweek' && !displayDays.includes(day)
  const shown = mutation.pending
    ? visibleEvents.map((event) => (event.id === mutation.pending!.id ? mutation.pending! : event))
    : visibleEvents
  const layouts = displayDays.map((date) => ({ date, segments: calendarSegments(shown, date) }))
  const hours = calendarHours(layouts.flatMap((layout) => layout.segments))
  const earlier = layouts
    .flatMap((layout) => layout.segments)
    .filter((segment) => segment.start < visibleMinutes.start - 1)
  const later = layouts.flatMap((layout) => layout.segments).filter((segment) => segment.end > visibleMinutes.end + 1)
  const dueRow = displayDays.some((date) => deadlineDays.has(date))
  const hourPx = lockedGeometry?.hour ?? (fit ? calendarFitHourPx(hours, gridHeight, expanded ? 32 : 44) : manualHourPx)
  const renderedHeight = lockedGeometry?.height ?? gridHeight
  const geometry = useRef({ height: renderedHeight, hour: hourPx })
  useLayoutEffect(() => {
    geometry.current = { height: renderedHeight, hour: hourPx }
  }, [renderedHeight, hourPx])
  const lockGeometry = useCallback((active: boolean) => setLockedGeometry(active ? geometry.current : null), [])
  const clock = campusClock(now, 'Europe/Berlin')
  const timeRows = Array.from({ length: 24 }, (_, index) => index)
  const dateLabel = (date: string, format: Intl.DateTimeFormatOptions) => localDate(`${date}T12:00:00Z`, format)
  const editable = canWrite && !mutation.busy
  const resizeHours = useCallback(
    (requested: number, pointerY?: number) => {
      const area = scroll.current
      const next = Math.max(40, Math.min(112, requested))
      const anchor = area
        ? pointerY === undefined
          ? area.clientHeight / 2
          : pointerY - area.getBoundingClientRect().top
        : 0
      const nextScroll = area ? ((area.scrollTop + anchor - 10) / hourPx) * next + 10 - anchor : 0
      setHourPx(next)
      requestAnimationFrame(() => {
        if (area?.isConnected) area.scrollTop = nextScroll
      })
    },
    [hourPx, setHourPx],
  )
  function openCreate(draft?: CalendarDraft) {
    const slot = draft ?? calendarSlot(day, 9 * 60, 10 * 60)
    if (!slot || !editable) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : newButton.current
    setSelected(null)
    setEditor({ event: null, draft: slot })
    setGestureError('')
    mutation.clearFailure()
  }
  const gesture = useCalendarGesture({
    scroll,
    body,
    days: displayDays,
    hourPx,
    enabled: editable && !editor && !selected,
    onCreate: openCreate,
    onSave: (draft, event) => {
      setGestureError('')
      if ((event.series_count ?? 0) > 1) {
        setSelected(null)
        setEditor({ event, draft })
      } else void mutation.save(draft, event)
    },
    onInvalid: () => setGestureError(t('calendarInvalidTime')),
    onTrackingChange: lockGeometry,
  })
  useCalendarShortcuts(!editor && !selected && !gesture.tracking, {
    onToday,
    onStep: (direction) => onDay(calendarStep(day, view, direction)),
    onView,
    onCreate: () => openCreate(),
  })
  const handledRequest = useRef('')
  useEffect(() => {
    if (!createRequest || handledRequest.current === createRequest || !editable) return
    handledRequest.current = createRequest
    openCreate()
    // The request is the trigger; openCreate reads the current day when it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequest, editable])
  useLayoutEffect(() => {
    const area = scroll.current
    if (!area || mobile || view === 'month') return
    const measure = () =>
      setGridHeight(
        Math.round(
          Math.max(expanded ? 180 : 460, Math.min(760, window.innerHeight - area.getBoundingClientRect().top - 56)),
        ),
      )
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (area.parentElement) observer?.observe(area.parentElement)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [mobile, view, loading, expanded, scrollArea, dueRow])
  const previousLayout = useRef({
    key: '',
    area: null as HTMLDivElement | null,
    fit: false,
    hour: 0,
    height: 0,
    start: 0,
    end: 0,
  })
  useLayoutEffect(() => {
    const key = `${view === 'day' ? day : start}:${view}:${mobile}:${loading}:${expanded}`
    const previous = previousLayout.current
    if (
      scroll.current &&
      !lockedGeometry &&
      (previous.area !== scrollArea ||
        previous.key !== key ||
        (fit &&
          (!previous.fit ||
            previous.hour !== hourPx ||
            previous.height !== renderedHeight ||
            previous.start !== hours.start ||
            previous.end !== hours.end)))
    ) {
      scroll.current.scrollTop = (fit ? hours.start : 8) * hourPx
    }
    previousLayout.current = {
      key,
      area: scrollArea,
      fit: !!fit,
      hour: hourPx,
      height: renderedHeight,
      start: hours.start,
      end: hours.end,
    }
  }, [
    day,
    start,
    view,
    mobile,
    loading,
    expanded,
    scrollArea,
    fit,
    hourPx,
    renderedHeight,
    hours.start,
    hours.end,
    lockedGeometry,
  ])
  useLayoutEffect(() => {
    const area = scroll.current
    if (!area) return
    const update = () => {
      const next = {
        start: ((area.scrollTop - 10) / hourPx) * 60,
        end: ((area.scrollTop + area.clientHeight - 10) / hourPx) * 60,
      }
      setVisibleMinutes((previous) => (previous.start === next.start && previous.end === next.end ? previous : next))
    }
    update()
    area.addEventListener('scroll', update, { passive: true })
    return () => area.removeEventListener('scroll', update)
  }, [hourPx, renderedHeight, day, start, view, mobile, loading, expanded, scrollArea, fit, hours.start, hours.end])
  useEffect(() => {
    const area = scroll.current
    if (!area) return
    const zoom = (wheel: WheelEvent) => {
      if (!wheel.ctrlKey || mutation.busy || editor || selected || gesture.tracking) return
      wheel.preventDefault()
      resizeHours(hourPx * Math.exp(-wheel.deltaY * 0.005), wheel.clientY)
    }
    area.addEventListener('wheel', zoom, { passive: false })
    return () => area.removeEventListener('wheel', zoom)
  }, [
    hourPx,
    resizeHours,
    view,
    mobile,
    loading,
    expanded,
    scrollArea,
    mutation.busy,
    editor,
    selected,
    gesture.tracking,
  ])

  function appointment(event: CalendarAppointment, style?: CSSProperties, date?: string, resize = false) {
    return (
      <CalendarAppointmentBlock
        key={event.id}
        event={event}
        style={style}
        date={date}
        resize={resize}
        now={now}
        textScale={textScale}
        editable={editable}
        busy={mutation.busy}
        saving={mutation.busy && mutation.subject?.id === event.id}
        dragging={gesture.preview?.event?.id === event.id}
        onDrag={gesture.begin}
        onOpen={(opened, source) => {
          if (!gesture.consumeClick(opened.id)) openEvent(opened, source)
        }}
        onResizeClick={(resized, source) => {
          if (gesture.consumeClick(resized.id)) return
          opener.current = source
          setSelected(null)
          setEditor({ event: resized, draft: resized })
        }}
        onKeyboardChange={(draft, changed, source) => {
          if (!draft) {
            setGestureError(t('calendarInvalidTime'))
            return
          }
          setGestureError('')
          saveFromKeyboard(draft, changed, source)
        }}
      />
    )
  }

  function saveFromKeyboard(draft: CalendarDraft, event: CalendarAppointment, source: HTMLButtonElement) {
    if ((event.series_count ?? 0) > 1) {
      opener.current = source
      setSelected(null)
      setEditor({ event, draft })
      return
    }
    const workspace = source.closest('.calendar-workspace')
    void mutation.save(draft, event).then(() =>
      requestAnimationFrame(() => {
        if (document.activeElement !== document.body && document.activeElement !== source) return
        const target =
          workspace?.querySelector<HTMLButtonElement>(
            `[data-testid="timetable-event-${event.id}"] [data-calendar-trigger]`,
          ) ??
          workspace?.querySelector<HTMLButtonElement>('.calendar-weekend-notice button') ??
          newButton.current
        target?.focus()
      }),
    )
  }

  function dayPicker() {
    return (
      <CalendarDayPicker
        days={pickerDays}
        day={day}
        today={today}
        marked={(date) => calendarSegments(visibleEvents, date).length > 0 || deadlineDays.has(date)}
        onDay={onDay}
      />
    )
  }

  function openEvent(event: CalendarAppointment, source: HTMLElement) {
    opener.current = source
    setSelected(event)
    setEditor(null)
    mutation.clearFailure()
    setGestureError('')
  }

  function deadlineList(date: string, time = true): ReactNode[] {
    return (deadlineDays.get(date) ?? []).map((item) => (
      <CalendarDeadline key={item.key} item={item} time={time} onOpen={() => onDeadline(item)} />
    ))
  }

  /** The days listed on a narrow screen: the whole week in the week view, otherwise the chosen day. */
  function agenda() {
    const listed = view === 'week' ? days : [day]
    const filled = listed.filter((date) => calendarSegments(shown, date).length || deadlineDays.has(date))
    return (
      <div className="calendar-agenda">
        {(view === 'week' ? filled : listed).map((date) => (
          <section key={date}>
            <h3>{dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            {deadlineList(date)}
            {calendarSegments(shown, date).map((segment) => appointment(segment.event))}
            {!filled.includes(date) &&
              (month ? (
                <p className="calendar-agenda-empty">{workspace('dayEmpty')}</p>
              ) : (
                <Empty title={t('noClassesToday')} text={t('calendarChooseDay')} />
              ))}
          </section>
        ))}
        {view === 'week' && !filled.length && <Empty title={t('noClassesWeek')} text={t('timetableEmptyHint')} />}
      </div>
    )
  }

  function monthView() {
    return (
      <CalendarMonth
        day={day}
        today={today}
        now={now}
        events={shown}
        deadlines={deadlineDays}
        compact={mobile}
        onDay={onDay}
        onShowDay={(date) => {
          onDay(date)
          onView('day')
        }}
        onCreate={(date) => {
          onDay(date)
          const slot = calendarSlot(date, 9 * 60, 10 * 60)
          if (slot) openCreate(slot)
        }}
        onEvent={openEvent}
        onDeadline={onDeadline}
      />
    )
  }

  // A mutation response can precede the refreshed series metadata. Enrich an open
  // editor only at the same event revision, preserving its draft and conflict guard.
  const editorEvent = editor?.event
    ? (events.find((event) => event.id === editor.event!.id && event.revision === editor.event!.revision) ??
      editor.event)
    : null

  const calendar = (
    <div className="calendar-workspace" aria-busy={loading || mutation.busy}>
      {showSidebar && (
        <CalendarSidebar
          day={day}
          today={today}
          events={events}
          hidden={hiddenCourses}
          onDay={(date) => {
            onDay(date)
            if (view === 'workweek' && !calendarDisplayDays(date, view).includes(date)) onView('day')
          }}
          onToggle={(title) =>
            setHiddenCourses((previous) => {
              const next = new Set(previous)
              if (next.has(title)) next.delete(title)
              else next.add(title)
              return next
            })
          }
        />
      )}
      <div className="calendar-main">
        <CalendarToolbar
          day={day}
          view={view}
          onView={onView}
          onStep={(direction) => onDay(calendarStep(day, view, direction))}
          onToday={onToday}
        >
          {actions}
          {expanded ? (
            <Dialog.Close asChild>
              <Button size="sm" variant="outline" disabled={gesture.tracking}>
                <Minimize2 size={15} />
                {workspace('closeExpanded')}
              </Button>
            </Dialog.Close>
          ) : (
            <Dialog.Trigger asChild>
              <Button
                size="icon-sm"
                variant="ghost"
                className="calendar-expand"
                disabled={gesture.tracking}
                aria-label={workspace('expandView')}
                title={workspace('expand')}
              >
                <Maximize2 size={15} />
              </Button>
            </Dialog.Trigger>
          )}
          <Button
            ref={newButton}
            size="sm"
            className="calendar-create"
            disabled={!editable}
            aria-keyshortcuts="C"
            onClick={() => openCreate()}
          >
            <Plus size={15} />
            {t('calendarNew')}
          </Button>
        </CalendarToolbar>
        {view === 'workweek' && (weekendCount > 0 || (mobile && weekendSelected)) && (
          <div className="calendar-weekend-notice">
            <span>{weekendCount ? workspace('weekend', { count: weekendCount }) : workspace('weekendSelected')}</span>
            <button
              type="button"
              onClick={() => {
                if (mobile) {
                  onDay(
                    weekendSelected
                      ? day
                      : (days.slice(5).find((date) => calendarSegments(visibleEvents, date).length) ?? days[5]),
                  )
                  onView('day')
                } else onView('week')
              }}
            >
              {workspace('showWeekend')}
            </button>
          </div>
        )}
        {(mutation.failure || gestureError) && (
          <div className="calendar-edit-error" role="alert">
            <span>
              {mutation.failure || gestureError}
              {mutation.conflict && <small>{workspace('retryConflictHint')}</small>}
            </span>
            {mutation.retryable && (
              <button type="button" disabled={!editable} onClick={() => void mutation.retryLast()}>
                {workspace('retry')}
              </button>
            )}
            <button
              type="button"
              disabled={mutation.busy}
              aria-label={workspace('dismissError')}
              onClick={() => {
                mutation.clearFailure()
                setGestureError('')
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {!month && (mobile ? view !== 'week' : view === 'day') && dayPicker()}
        {loading && !events.length && !month ? (
          <Loading variant="rows" />
        ) : month ? (
          <>
            {monthView()}
            {mobile && agenda()}
          </>
        ) : mobile ? (
          agenda()
        ) : (
          <>
            <div className="calendar-time-head" style={{ '--calendar-days': displayDays.length } as CSSProperties}>
              {view !== 'day' && (
                <div className="calendar-head-days">
                  <span />
                  {dayPicker()}
                </div>
              )}
              {dueRow && (
                <div className="calendar-deadline-strip" role="group" aria-label={workspace('deadlinesRow')}>
                  <span>{workspace('deadlinesRow')}</span>
                  {displayDays.map((date) => (
                    <div key={date} data-deadline-day={date}>
                      {deadlineList(date, view === 'day')}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div
              className={`calendar-time-scroll ${view === 'day' ? 'is-day' : ''}`}
              style={{ height: `${renderedHeight}px` }}
              ref={attachScroll}
              tabIndex={0}
              role="region"
              aria-label={t('calendarTimeGrid')}
            >
              <div
                className="calendar-time-body"
                ref={body}
                style={
                  {
                    '--calendar-days': displayDays.length,
                    '--calendar-hour': `${hourPx}px`,
                    height: `${24 * hourPx}px`,
                  } as CSSProperties
                }
              >
                <div className="calendar-time-axis" aria-hidden="true">
                  {timeRows.map((hour) => (
                    <span key={hour} style={{ top: `${hour * hourPx}px` }}>
                      {String(hour).padStart(2, '0')}:00
                    </span>
                  ))}
                </div>
                {layouts.map(({ date, segments }) => (
                  <div
                    key={date}
                    data-calendar-day={date}
                    className={`calendar-time-column ${date === today ? 'is-today' : ''}`}
                    onPointerDown={(pointer) => {
                      if (pointer.target === pointer.currentTarget) gesture.begin(pointer, date)
                    }}
                  >
                    {segments.map((segment) =>
                      appointment(
                        segment.event,
                        {
                          top: `${(segment.start / 60) * hourPx}px`,
                          height: `${((segment.end - segment.start) / 60) * hourPx}px`,
                          left: `calc(${(segment.column / segment.columns) * 100}% + 3px)`,
                          width: `calc(${100 / segment.columns}% - 6px)`,
                        },
                        date,
                        ((segment.end - segment.start) / 60) * hourPx >= 64,
                      ),
                    )}
                    {gesture.preview?.draft &&
                      calendarSegments([{ id: -1, ...gesture.preview.draft }], date).map((segment) => (
                        <div
                          key={date}
                          className="calendar-drag-preview"
                          aria-hidden="true"
                          style={{
                            top: `${(segment.start / 60) * hourPx}px`,
                            height: `${((segment.end - segment.start) / 60) * hourPx}px`,
                          }}
                        >
                          <strong>{gesture.preview?.draft?.title || t('calendarNew')}</strong>
                          <span>
                            {localDate(segment.event.starts_at, { hour: '2-digit', minute: '2-digit' })}
                            {segment.event.ends_at &&
                              ` – ${localDate(segment.event.ends_at, { hour: '2-digit', minute: '2-digit' })}`}
                          </span>
                        </div>
                      ))}
                    {date === clock.day && (
                      <div
                        className="calendar-now-line"
                        aria-hidden="true"
                        style={{ top: `${(clock.minutes / 60) * hourPx}px` }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
        {!mobile && !month && (earlier.length > 0 || later.length > 0) && (
          <div className="calendar-scroll-notice">
            {earlier.length > 0 && (
              <button
                type="button"
                disabled={gesture.tracking}
                onClick={() => {
                  if (scroll.current)
                    scroll.current.scrollTop = Math.max(
                      0,
                      (Math.min(...earlier.map((segment) => segment.start)) / 60) * hourPx,
                    )
                }}
              >
                {workspace('earlierAppointments', { count: new Set(earlier.map((segment) => segment.event.id)).size })}
              </button>
            )}
            {later.length > 0 && (
              <button
                type="button"
                disabled={gesture.tracking}
                onClick={() => {
                  if (scroll.current)
                    scroll.current.scrollTop =
                      (Math.max(...later.map((segment) => segment.end)) / 60) * hourPx +
                      20 -
                      scroll.current.clientHeight
                }}
              >
                {workspace('laterAppointments', { count: new Set(later.map((segment) => segment.event.id)).size })}
              </button>
            )}
          </div>
        )}
        <div className="calendar-interaction-hint">
          <span role="status">
            {mutation.busy && <Loader2 size={14} className="calendar-saving-icon" aria-hidden="true" />}
            {!mutation.busy && mutation.message && <Check size={14} aria-hidden="true" />}
            {mutation.busy
              ? mutation.subject
                ? workspace('savingEvent', { title: splitAppointmentTitle(mutation.subject.title).title })
                : t('calendarSaving')
              : mutation.message ||
                (mobile ? t('calendarTapHint') : month ? workspace('monthHint') : workspace('interactionHint'))}
          </span>
          {mutation.undo && (
            <button type="button" disabled={!editable} onClick={() => void mutation.undoLast()}>
              <Undo2 size={14} />
              {t('calendarUndo')}
            </button>
          )}
          {!mobile && <span className="calendar-shortcuts">{workspace('shortcuts')}</span>}
          {!mobile && !month && (
            <CalendarZoom
              fit={!!fit}
              hourPx={hourPx}
              disabled={mutation.busy || gesture.tracking}
              onFit={() => {
                setFit(true)
                if (fit && scroll.current) scroll.current.scrollTop = hours.start * hourPx
              }}
              onResize={resizeHours}
            />
          )}
        </div>
      </div>
      {!mobile && month && (
        <CalendarDayContext
          day={day}
          segments={calendarSegments(shown, day)}
          deadlines={deadlineList(day)}
          editable={editable}
          onEvent={openEvent}
          onCreate={() => openCreate()}
          onShowDay={() => onView('day')}
        />
      )}
      <CalendarEventDialog
        selected={selected}
        editor={editor}
        editorEvent={editorEvent}
        mutation={mutation}
        editable={editable}
        opener={opener}
        fallback={newButton}
        onSelect={setSelected}
        onEdit={setEditor}
      />
    </div>
  )
  return (
    <Dialog.Root open={expanded} onOpenChange={setExpanded}>
      {!expanded && calendar}
      {/* Unmount before returning inline, so the closing portal cannot duplicate trigger refs. */}
      {expanded && (
        <Dialog.Portal>
          <Dialog.Overlay className="calendar-dialog-overlay calendar-expanded-overlay" />
          <Dialog.Content
            className="calendar-expanded"
            onEscapeKeyDown={(event) => {
              if (gesture.tracking) event.preventDefault()
            }}
          >
            <Dialog.Title className="sr-only">{t('timetableTitle')}</Dialog.Title>
            <Dialog.Description className="sr-only">{workspace('expandedHint')}</Dialog.Description>
            {calendar}
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  )
}
