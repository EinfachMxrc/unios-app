// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { DoorOpen, ExternalLink, LogIn, RefreshCw } from 'lucide-react'
import { localDate, useApi } from '@/api'
import { Shell } from '@/components/Shell'
import { Button } from '@/components/ui/button'
import { Empty, Failure, Loading } from '@/components/State'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { useT } from '@/i18n/useT'
import { isDesktopApp, openRoomBooking } from '@/lib/desktop'
import { campusClock } from '@/lib/mensa'
import {
  berlinEpoch,
  bookingDays,
  FIRST_SLOT,
  freeRun,
  MIN_PERSONS,
  offerSlots,
  roomDay,
  roomDayShort,
  SLOT_COUNT,
  SLOT_MINUTES,
  slotTime,
  type RoomConfig,
  type SlotState,
} from '@/lib/rooms'
import { sharedRoomScanner } from '@/lib/roomScanner'
import './RoomsPage.css'

type CellState = SlotState | 'mine'
const REASONS = ['page', 'offer', 'refusal', 'link', 'time'] as const

function reasonKey(reason: string) {
  const known = REASONS.find((value) => value === reason)
  return known ? (`reason.${known}` as const) : ('reason.other' as const)
}
type Booking = { room: string; start: number }

export function RoomsPage() {
  const { t } = useT('rooms')
  const { data: config, error, loading } = useApi<RoomConfig>('/api/rooms/config')
  const desktop = isDesktopApp()
  return (
    <Shell title={t('title')}>
      <div className="rooms-page">
        <p className="rooms-intro">{t('intro')}</p>
        {error && <Failure message={error} />}
        {loading && <Loading />}
        {config && !config.url && <Empty icon={DoorOpen} title={t('title')} text={t('unconfigured')} />}
        {config?.url && desktop && config.rooms.length > 0 && <RoomOverview url={config.url} rooms={config.rooms} />}
        {config?.url && !desktop && (
          <section className="room-browser">
            <p className="room-hint">{t('browserHint')}</p>
            <Button asChild>
              <a href={config.url} target="_blank" rel="noreferrer">
                {t('browserOpen')}
                <ExternalLink size={16} />
              </a>
            </Button>
          </section>
        )}
      </div>
    </Shell>
  )
}

function RoomOverview({ url, rooms }: { url: string; rooms: string[] }) {
  const { t } = useT('rooms')
  const scanner = sharedRoomScanner()
  const state = useSyncExternalStore(scanner.subscribe, scanner.getState)
  const [now, setNow] = useState(Date.now)
  const today = campusClock(new Date(now), 'Europe/Berlin').day
  const days = useMemo(() => bookingDays(today), [today])
  const [day, setDay] = useState(today)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [message, setMessage] = useState('')
  const roomKey = rooms.join(',')

  useEffect(() => {
    scanner.activate(roomKey.split(','), day)
    return () => scanner.deactivate()
    // The day is passed on through select(); re-activating would restart the loop needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanner, roomKey])
  useEffect(() => scanner.select(day), [scanner, day])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!days.includes(day)) setDay(days[0])
  }, [day, days])

  const saved = state.days[day]
  const live = state.scanning?.day === day ? state.scanning : null
  const grid = saved?.grid ?? live?.grid ?? null
  const unclear = (live ?? saved)?.unclear ?? {}
  const hints = (live ?? saved)?.hints ?? []
  const unclearCount = Object.values(unclear).reduce((sum, count) => sum + count, 0)
  const cells = useMemo(() => {
    const result: Record<string, CellState[]> = {}
    for (const room of rooms) {
      result[room] = Array.from({ length: SLOT_COUNT }, (_, index) => {
        if (berlinEpoch(day, FIRST_SLOT + index * SLOT_MINUTES) * 1000 < now) return 'past'
        return grid?.[room]?.[index] ?? 'pending'
      })
    }
    for (const offer of state.mine) {
      const range = offerSlots(offer, day)
      if (range && result[offer.room])
        for (let index = range.start; index < range.start + range.count; index++) result[offer.room][index] = 'mine'
    }
    return result
  }, [rooms, grid, day, now, state.mine])

  async function connect() {
    setMessage('')
    try {
      await openRoomBooking()
    } catch {
      setMessage(t('sessionLogin'))
    }
  }
  const label = (room: string) => (room === '5-U11a' ? t('quietRoom') : room === '4-033' ? t('groupRoom') : room)
  const stateLabel = (cell: CellState) => t(cell === 'pending' ? 'notScanned' : cell)
  const ready = state.session === 'ready'

  return (
    <>
      <nav className="room-days" aria-label={t('days')}>
        {days.map((value, index) => {
          const short = roomDayShort(value)
          return (
            <button
              key={value}
              type="button"
              aria-pressed={value === day}
              className={state.days[value] ? 'is-scanned' : undefined}
              onClick={() => setDay(value)}
            >
              <span>{index === 0 ? t('today') : short.weekday}</span>
              <strong>{short.date}</strong>
            </button>
          )
        })}
      </nav>

      <div className="room-status">
        {!ready || state.problem === 'login-required' ? (
          <>
            <p>{state.session === 'closed' || state.session === 'unknown' ? t('sessionClosed') : t('sessionLogin')}</p>
            <Button onClick={() => void connect()}>
              <LogIn size={16} />
              {t('connect')}
            </Button>
          </>
        ) : (
          <>
            <p role="status">
              {live
                ? t('scanning', { room: live.room, count: live.requests })
                : saved
                  ? t('checkedAt', {
                      time: localDate(new Date(saved.checkedAt).toISOString(), { hour: '2-digit', minute: '2-digit' }),
                    })
                  : t('waiting')}
            </p>
            <div className="room-status-actions">
              <Button variant="outline" size="sm" disabled={Boolean(live)} onClick={() => scanner.refresh(day)}>
                <RefreshCw size={15} />
                {t('refresh')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void connect()}>
                {t('showWindow')}
              </Button>
            </div>
          </>
        )}
      </div>
      {state.problem === 'failed' && (
        <p className="room-message">
          {t('failed')} {state.problemCode && t('code', { code: state.problemCode })}
        </p>
      )}
      {state.problem === 'unclear' && <p className="room-message">{t('pausedUnclear')}</p>}
      {hints.length > 0 && unclearCount > 0 && (
        <p className="room-message">{t('providerHint', { hints: hints.join(' · ') })}</p>
      )}
      {unclearCount > 0 && (
        <p className="room-message">
          {t('unclearSummary', {
            count: unclearCount,
            reasons: Object.entries(unclear)
              .map(([reason, count]) => `${t(reasonKey(reason))} (${count})`)
              .join(', '),
          })}
        </p>
      )}
      {message && (
        <p role="status" className="room-message">
          {message}
        </p>
      )}

      {saved?.end === 'advance-limit' || saved?.end === 'day-limit' ? (
        <p className="room-message">{t(saved.end === 'day-limit' ? 'dayLimit' : 'advanceLimit')}</p>
      ) : (
        <div className="room-grid-scroll">
          <table className="room-grid">
            <caption>{t('grid', { day: roomDay(day) })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('room')}</th>
                {Array.from({ length: SLOT_COUNT / 2 }, (_, hour) => (
                  <th key={hour} scope="colgroup" colSpan={2}>
                    {slotTime(hour * 2).slice(0, 2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rooms.map((room) => (
                <tr key={room}>
                  <th scope="row">{label(room)}</th>
                  {cells[room].map((cell, index) => {
                    const text = t('cell', {
                      room,
                      from: slotTime(index),
                      to: slotTime(index + 1),
                      state: stateLabel(cell),
                    })
                    return (
                      <td key={index} className={`is-${cell}`}>
                        {cell === 'free' && ready ? (
                          <button
                            type="button"
                            aria-label={text}
                            title={text}
                            onClick={() => {
                              setMessage('')
                              setBooking({ room, start: index })
                            }}
                          />
                        ) : (
                          <span title={text} aria-label={text} role="img" />
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ul className="room-legend">
        {(['free', 'busy', 'mine', 'unknown', 'pending', 'past'] as const).map((cell) => (
          <li key={cell}>
            <span className={`is-${cell}`} />
            {stateLabel(cell)}
          </li>
        ))}
      </ul>
      <p className="room-hint">{t('scanHint')}</p>
      <footer className="room-footer">
        <a href={url} target="_blank" rel="noreferrer">
          {t('source')}
          <ExternalLink size={14} />
        </a>
      </footer>

      {booking && (
        <BookingDialog
          day={day}
          booking={booking}
          slots={cells[booking.room].map((cell) => (cell === 'free' ? 'free' : 'busy'))}
          onDone={(text) => {
            setBooking(null)
            if (text) setMessage(text)
          }}
        />
      )}
    </>
  )
}

function BookingDialog({
  day,
  booking,
  slots,
  onDone,
}: {
  day: string
  booking: Booking
  slots: SlotState[]
  onDone: (message: string) => void
}) {
  const { t } = useT('rooms')
  const scanner = sharedRoomScanner()
  const longest = Math.max(1, freeRun(slots, booking.start))
  const [count, setCount] = useState(Math.min(longest, 3))
  const [persons, setPersons] = useState(MIN_PERSONS)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    const startTime = slotTime(booking.start)
    const selection = { day, persons, startTime, duration: count * SLOT_MINUTES, room: booking.room }
    const outcome = await scanner.exclusive(async () => {
      const fresh = await scanner.check(selection)
      scanner.learn(day, booking.room, booking.start, count, fresh)
      if (fresh.status !== 'offered') return fresh.status === 'unavailable' ? 'taken' : fresh.status
      return (await scanner.book(fresh.offer, day)).status
    })
    const texts: Record<string, string> = {
      booked: t('booked', {
        room: booking.room,
        day: roomDay(day),
        from: startTime,
        to: slotTime(booking.start + count),
      }),
      unknown: t('bookUnknown'),
      taken: t('taken'),
      'login-required': t('sessionLogin'),
      'day-limit': t('dayLimitBooking'),
    }
    if (outcome === 'taken') scanner.refresh(day)
    onDone(texts[outcome] ?? t('bookFailed'))
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onDone('')
      }}
    >
      <DialogContent className="room-book-dialog">
        <DialogTitle>{t('bookTitle', { room: booking.room })}</DialogTitle>
        <DialogDescription>{t('bookDay', { day: roomDay(day), time: slotTime(booking.start) })}</DialogDescription>
        <div className="room-book-fields">
          <label>
            {t('duration')}
            <select
              className="native-select"
              value={count}
              disabled={busy}
              onChange={(event) => setCount(Number(event.target.value))}
            >
              {Array.from({ length: longest }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>
                  {t('durationOption', {
                    from: slotTime(booking.start),
                    to: slotTime(booking.start + value),
                    minutes: value * SLOT_MINUTES,
                  })}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('persons')}
            <input
              type="number"
              min={MIN_PERSONS}
              max={30}
              value={persons}
              disabled={busy}
              onChange={(event) =>
                setPersons(Math.min(30, Math.max(MIN_PERSONS, Math.round(Number(event.target.value) || MIN_PERSONS))))
              }
            />
          </label>
        </div>
        <p className="room-hint">{t('bookHint')}</p>
        <div className="room-book-actions">
          <Button variant="outline" autoFocus disabled={busy} onClick={() => onDone('')}>
            {t('cancel')}
          </Button>
          <Button disabled={busy} onClick={() => void confirm()}>
            {busy ? t('booking') : t('book')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
