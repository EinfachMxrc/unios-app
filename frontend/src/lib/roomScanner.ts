// SPDX-License-Identifier: AGPL-3.0-or-later
// Keeps the room overview filling in the background: the shown day first, then the rest of the
// bookable two weeks. One request at a time; the desktop bridge also enforces one per second.
import { bookRoom, checkRoomAvailability, roomBookingStatus } from './desktop'
import { campusClock } from './mensa'
import {
  applyOffers,
  bookingDays,
  emptyGrid,
  offerSlots,
  scanRoom,
  SLOT_COUNT,
  type BookingResult,
  type BookingSelection,
  type BookingSession,
  type RoomAvailability,
  type RoomGrid,
  type RoomOffer,
  type ScanEnd,
} from './rooms'

/** Why answers stayed unclear: only the name of the failed check, never page text. */
export type UnclearReasons = Record<string, number>
export type DayResult = {
  grid: RoomGrid
  checkedAt: number
  end: 'done' | 'advance-limit' | 'partial'
  unclear?: UnclearReasons
  /** Short notices the provider showed with unclear answers. */
  hints?: string[]
}
export type ScanProgress = {
  day: string
  room: string
  requests: number
  grid: RoomGrid
  unclear: UnclearReasons
  hints: string[]
}
export type ScannerState = {
  session: BookingSession | 'unknown'
  days: Record<string, DayResult>
  scanning: ScanProgress | null
  problem: 'login-required' | 'failed' | 'unclear' | null
  /** Native error code of the last failed request, for support. */
  problemCode: string | null
  mine: RoomOffer[]
}
export type ScannerBridge = {
  status: () => Promise<BookingSession>
  check: (selection: BookingSelection) => Promise<RoomAvailability>
  book: (offer: RoomOffer) => Promise<BookingResult>
  sleep: (ms: number) => Promise<void>
  now: () => number
  today: () => string
}

const STORAGE_KEY = 'unios.rooms.overview.v1'
/** Today changes quickly; later days only need an occasional refresh. */
export const TODAY_REFRESH = 15 * 60_000
export const LATER_REFRESH = 2 * 60 * 60_000
const UNCLEAR_LIMIT = 6

/** Days that need a scan, most important first. Without an open page only never-scanned days continue. */
export function nextDay(
  state: Pick<ScannerState, 'days'>,
  days: string[],
  selected: string | null,
  active: boolean,
  now: number,
): string | null {
  const stale = (day: string) => {
    const result = state.days[day]
    if (!result) return true
    if (result.end === 'advance-limit') return now - result.checkedAt > LATER_REFRESH
    return now - result.checkedAt > (day === days[0] ? TODAY_REFRESH : LATER_REFRESH)
  }
  if (active && selected && days.includes(selected) && stale(selected)) return selected
  const missing = days.find((day) => !state.days[day])
  if (missing) return missing
  if (!active) return null
  return days.filter(stale).sort((a, b) => state.days[a].checkedAt - state.days[b].checkedAt)[0] ?? null
}

function bridgeError(error: unknown): 'busy' | 'login-required' | 'failed' {
  const text = String(error)
  if (text.includes('busy')) return 'busy'
  if (text.includes('login') || text.includes('closed')) return 'login-required'
  return 'failed'
}

export function createRoomScanner(bridge: ScannerBridge, storage: Storage | null = null) {
  let state: ScannerState = {
    session: 'unknown',
    days: {},
    scanning: null,
    problem: null,
    problemCode: null,
    mine: [],
  }
  let rooms: string[] = []
  let selected: string | null = null
  let active = false
  let running = false
  let forced: string | null = null
  /** Set when a day only produced unclear answers; automatic scans wait for a manual refresh. */
  let paused = false
  let bookingStep: Promise<unknown> | null = null
  let wake: (() => void) | null = null
  const listeners = new Set<() => void>()

  function load() {
    try {
      const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null') as Partial<ScannerState> | null
      if (saved && typeof saved === 'object') {
        state = { ...state, days: saved.days ?? {}, mine: Array.isArray(saved.mine) ? saved.mine : [] }
        prune()
      }
    } catch {
      storage?.removeItem(STORAGE_KEY)
    }
  }
  function prune() {
    const days = bookingDays(bridge.today())
    state.days = Object.fromEntries(Object.entries(state.days).filter(([day]) => days.includes(day)))
    state.mine = state.mine.filter((offer) => offer.from + offer.duration * 60 > bridge.now() / 1000)
  }
  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify({ days: state.days, mine: state.mine }))
    } catch {
      // Storage is only a convenience; the overview still works in memory.
    }
  }
  function set(change: Partial<ScannerState>) {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  function rest(ms: number) {
    return Promise.race([bridge.sleep(ms), new Promise<void>((resolve) => (wake = resolve))])
  }

  async function query(selection: BookingSelection, yieldToBooking = true): Promise<RoomAvailability> {
    for (;;) {
      while (yieldToBooking && bookingStep) await bookingStep.catch(() => undefined)
      try {
        return await bridge.check(selection)
      } catch (error) {
        const kind = bridgeError(error)
        if (kind !== 'busy') return { status: kind, reason: /booking-[a-z-]+/.exec(String(error))?.[0] ?? 'bridge' }
        await bridge.sleep(1200)
      }
    }
  }

  async function scanDay(day: string): Promise<ScanEnd> {
    const grid = emptyGrid(rooms, day, bridge.now() / 1000)
    const progress: ScanProgress = { day, room: rooms[0] ?? '', requests: 0, grid, unclear: {}, hints: [] }
    const publish = () =>
      set({ scanning: { ...progress, grid, unclear: { ...progress.unclear }, hints: [...progress.hints] } })
    let clear = 0
    let unclear = 0
    set({ scanning: progress })
    let end: ScanEnd = 'done'
    for (const room of rooms) {
      progress.room = room
      publish()
      // Rooms are asked for one person. If that answer is unclear, one retry asks for two people
      // (both recorded bookings used two); the room switches only if that retry is a real offer.
      let persons = 1
      let retried = false
      const ask = async (selection: BookingSelection) => {
        progress.requests++
        publish()
        return query({ ...selection, persons })
      }
      end = await scanRoom(grid, room, {
        day,
        persons: 1,
        query: async (selection) => {
          let result = await ask(selection)
          if (result.status === 'unknown' && !retried) {
            retried = true
            persons = 2
            const second = await ask(selection)
            if (second.status === 'offered') result = second
            else persons = 1
          }
          if (result.status === 'unknown') {
            unclear++
            const reason = result.reason ?? 'other'
            progress.unclear[reason] = (progress.unclear[reason] ?? 0) + 1
            for (const hint of result.hint ?? [])
              if (typeof hint === 'string' && !progress.hints.includes(hint) && progress.hints.length < 5)
                progress.hints.push(hint.slice(0, 140))
          } else if (result.status === 'offered' || result.status === 'unavailable') clear++
          if (result.status === 'failed' || result.status === 'login-required')
            set({ problemCode: result.reason ?? null })
          return result
        },
        // Six unclear answers without a single clear one: stop instead of sending hundreds more.
        stopped: () => !running || (forced !== null && forced !== day) || (clear === 0 && unclear >= UNCLEAR_LIMIT),
        changed: publish,
      })
      if (end !== 'done') break
    }
    if (end === 'stopped' && clear === 0 && unclear >= UNCLEAR_LIMIT) end = 'unclear'
    if (end === 'unclear') {
      set({
        days: {
          ...state.days,
          [day]: {
            grid,
            checkedAt: bridge.now(),
            end: 'partial',
            unclear: { ...progress.unclear },
            hints: [...progress.hints],
          },
        },
      })
      save()
    }
    if (end === 'done' || end === 'advance-limit') {
      set({
        days: {
          ...state.days,
          [day]: {
            grid,
            checkedAt: bridge.now(),
            end: end === 'done' ? 'done' : 'advance-limit',
            unclear: { ...progress.unclear },
            hints: [...progress.hints],
          },
        },
      })
      save()
    }
    set({ scanning: null })
    return end
  }

  async function loop() {
    if (running) return
    running = true
    try {
      while (running) {
        prune()
        const session = await bridge.status().catch(() => 'closed' as const)
        if (session !== state.session) set({ session })
        if (session !== 'ready' || rooms.length === 0) {
          if (!active) break
          await rest(3000)
          continue
        }
        if (paused && !forced) {
          if (!active) break
          await rest(30_000)
          continue
        }
        const day = forced ?? nextDay(state, bookingDays(bridge.today()), selected, active, bridge.now())
        forced = null
        if (!day) {
          if (!active) break
          await rest(30_000)
          continue
        }
        const end = await scanDay(day)
        if (end === 'unclear') {
          paused = true
          set({ problem: 'unclear' })
        } else if (end === 'login-required' || end === 'failed') {
          set({ problem: end, session: end === 'login-required' ? 'login-required' : state.session })
          if (!active) break
          await rest(end === 'failed' ? 60_000 : 20_000)
        } else if (state.problem) set({ problem: null, problemCode: null })
      }
    } finally {
      running = false
      set({ scanning: null })
    }
  }

  load()
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** While the page is open the scanner keeps days fresh; afterwards it only finishes the first pass. */
    activate(nextRooms: string[], day: string) {
      rooms = nextRooms
      selected = day
      active = true
      wake?.()
      void loop()
    },
    deactivate() {
      active = false
    },
    /** A day without any result is scanned next, interrupting a background day. */
    select(day: string) {
      selected = day
      if (!state.days[day] && state.scanning?.day !== day) forced = day
      wake?.()
    },
    /** Scans a day again now, interrupting a scan of another day. */
    refresh(day: string) {
      paused = false
      if (state.scanning?.day !== day) forced = day
      set({ problem: null })
      wake?.()
      void loop()
    },
    /** Runs a booking step between two overview requests, never in parallel with one. */
    async exclusive<T>(task: () => Promise<T>): Promise<T> {
      while (bookingStep) await bookingStep.catch(() => undefined)
      const run = task()
      bookingStep = run
      try {
        return await run
      } finally {
        bookingStep = null
      }
    },
    /** A check for the booking dialog; call it inside `exclusive`. */
    check: (selection: BookingSelection) => query(selection, false),
    async book(offer: RoomOffer, day: string): Promise<BookingResult> {
      let result: BookingResult
      try {
        result = await bridge.book(offer)
      } catch (error) {
        // These are refused natively before anything is sent; any other error may follow a sent request.
        const text = String(error)
        result = {
          status: /login|closed/.test(text) ? 'login-required' : /invalid|busy|stale/.test(text) ? 'failed' : 'unknown',
        }
      }
      if (result.status === 'booked') {
        const mine = [...state.mine, offer]
        const saved = state.days[day]
        const range = offerSlots(offer, day)
        let days = state.days
        if (saved && range) {
          const slots = [...saved.grid[offer.room]]
          for (let index = range.start; index < range.start + range.count; index++) slots[index] = 'busy'
          days = { ...days, [day]: { ...saved, grid: { ...saved.grid, [offer.room]: slots } } }
        }
        set({ mine, days })
        save()
      }
      return result
    },
    /** Applies a fresh provider answer for one room to the stored day, e.g. before booking. */
    learn(day: string, room: string, start: number, count: number, result: RoomAvailability) {
      const saved = state.days[day]
      if (!saved || !saved.grid[room]) return
      const grid = { ...saved.grid, [room]: [...saved.grid[room]] }
      if (result.status === 'offered') applyOffers(grid, [result.offer], day)
      if (result.status === 'offered' || result.status === 'unavailable') applyOffers(grid, result.alternatives, day)
      if (result.status === 'unavailable' && count === 1 && start < SLOT_COUNT) grid[room][start] = 'busy'
      set({ days: { ...state.days, [day]: { ...saved, grid } } })
      save()
    },
    stop() {
      running = false
      active = false
      wake?.()
    },
  }
}

export type RoomScanner = ReturnType<typeof createRoomScanner>

let shared: RoomScanner | null = null

/** One scanner per app session, so the overview keeps filling when the page is left. */
export function sharedRoomScanner(): RoomScanner {
  shared ??= createRoomScanner(
    {
      status: roomBookingStatus,
      check: checkRoomAvailability,
      book: bookRoom,
      sleep: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
      now: Date.now,
      today: () => campusClock(new Date(), 'Europe/Berlin').day,
    },
    typeof localStorage === 'undefined' ? null : localStorage,
  )
  return shared
}
