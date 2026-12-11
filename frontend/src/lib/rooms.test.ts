// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
/// <reference types="node" />
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  berlinEpoch,
  berlinLocal,
  emptyGrid,
  freeRun,
  matchesRooms,
  offerSlots,
  scanRoom,
  slotTime,
  type BookingSelection,
  type RoomAvailability,
  type RoomOffer,
} from './rooms'
import { createRoomScanner, nextDay, TODAY_REFRESH, type ScannerBridge } from './roomScanner'

const availabilityScript = readFileSync(resolve('../desktop/src-tauri/src/room_availability.js'), 'utf8')
const bookScript = readFileSync(resolve('../desktop/src-tauri/src/room_book.js'), 'utf8')

const day = '2026-10-05'
const selection: BookingSelection = { day, persons: 2, startTime: '09:00', duration: 90, room: '' }
const at = (time: string, date = day) => berlinEpoch(date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))

describe('campus clock', () => {
  it('converts both summer and winter time without drifting off the half-hour grid', () => {
    expect(berlinEpoch('2026-10-05', 9 * 60)).toBe(Date.parse('2026-10-05T07:00:00Z') / 1000)
    expect(berlinEpoch('2026-12-11', 20 * 60)).toBe(Date.parse('2026-12-11T19:00:00Z') / 1000)
    expect(berlinLocal(Date.parse('2026-12-11T19:00:00Z') / 1000)).toEqual({ day: '2026-12-11', minutes: 1200 })
    expect(slotTime(0)).toBe('08:00')
    expect(slotTime(27)).toBe('21:30')
  })
  it('maps provider offers onto slots of the right day only', () => {
    expect(offerSlots({ room: '4-031', from: at('09:30'), duration: 90 }, day)).toEqual({ start: 3, count: 3 })
    expect(offerSlots({ room: '4-031', from: at('09:30'), duration: 90 }, '2026-10-06')).toBeNull()
    expect(offerSlots({ room: '4-031', from: at('07:30'), duration: 30 }, day)).toBeNull()
    expect(offerSlots({ room: '4-031', from: at('21:30'), duration: 60 }, day)).toBeNull()
  })
})

/** A fictional provider: rooms are refused whenever a request overlaps one of the occupied slots. */
function fakeProvider(occupied: Record<string, number[]>, alternatives: RoomOffer[] = []) {
  const requests: BookingSelection[] = []
  const query = async (input: BookingSelection): Promise<RoomAvailability> => {
    requests.push(input)
    const start = (Number(input.startTime.slice(0, 2)) * 60 + Number(input.startTime.slice(3)) - 480) / 30
    const count = input.duration / 30
    const taken = (occupied[input.room] ?? []).some((slot) => slot >= start && slot < start + count)
    if (taken) return { status: 'unavailable', alternatives }
    return {
      status: 'offered',
      offer: { room: input.room, from: at(input.startTime, input.day), duration: input.duration },
      alternatives: [],
    }
  }
  return { query, requests }
}

describe('room scan', () => {
  it('needs one request per three free hours and pins down occupied half hours by halving', async () => {
    const grid = emptyGrid(['4-031'], day, 0)
    const free = fakeProvider({})
    expect(await scanRoom(grid, '4-031', { day, persons: 1, query: free.query, stopped: () => false })).toBe('done')
    expect(free.requests).toHaveLength(5)
    expect(grid['4-031'].every((slot) => slot === 'free')).toBe(true)
    expect(free.requests.every((request) => request.duration <= 180 && request.room === '4-031')).toBe(true)

    const busyGrid = emptyGrid(['4-031'], day, 0)
    const busy = fakeProvider({ '4-031': [4, 5, 13] })
    await scanRoom(busyGrid, '4-031', { day, persons: 1, query: busy.query, stopped: () => false })
    const expected = Array.from({ length: 28 }, (_, index) => ([4, 5, 13].includes(index) ? 'busy' : 'free'))
    expect(busyGrid['4-031']).toEqual(expected)
    expect(busy.requests.length).toBeLessThan(20)
  })
  it('uses the provider’s alternatives and skips the past part of today', async () => {
    const now = at('12:10')
    const grid = emptyGrid(['4-031', '4-032'], day, now)
    expect(grid['4-031'].slice(0, 9).every((slot) => slot === 'past')).toBe(true)
    expect(grid['4-031'][9]).toBe('pending')
    const provider = fakeProvider({ '4-031': [10] }, [{ room: '4-032', from: at('13:00'), duration: 60 }])
    await scanRoom(grid, '4-031', { day, persons: 1, query: provider.query, stopped: () => false })
    expect(provider.requests[0].startTime).toBe('12:30')
    expect(grid['4-031'][10]).toBe('busy')
    expect(grid['4-032'].slice(10, 12)).toEqual(['free', 'free'])
  })
  it('keeps unclear answers unknown and stops on missing sign-in or limits', async () => {
    for (const status of ['unknown', 'login-required', 'advance-limit', 'failed'] as const) {
      const grid = emptyGrid(['4-031'], day, 0)
      const query = vi.fn(async () => ({ status }) as RoomAvailability)
      const end = await scanRoom(grid, '4-031', { day, persons: 1, query, stopped: () => false })
      expect(end).toBe(status === 'unknown' ? 'done' : status)
      expect(grid['4-031'].every((slot) => slot === (status === 'unknown' ? 'unknown' : 'pending'))).toBe(true)
      expect(query).toHaveBeenCalledTimes(status === 'unknown' ? 5 : 1)
    }
    const grid = emptyGrid(['4-031'], day, 0)
    expect(await scanRoom(grid, '4-031', { day, persons: 1, query: fakeProvider({}).query, stopped: () => true })).toBe(
      'stopped',
    )
  })
  it('offers only contiguous free time up to three hours', () => {
    const slots = emptyGrid(['4-031'], day, 0)['4-031'].map((_, index) => (index === 7 ? 'busy' : 'free'))
    expect(freeRun(slots, 0)).toBe(6)
    expect(freeRun(slots, 4)).toBe(3)
    expect(freeRun(slots, 7)).toBe(0)
  })
  it('can be discovered through German and English room searches', () => {
    expect(matchesRooms('Raumbuchung')).toBe(true)
    expect(matchesRooms('rooms')).toBe(true)
    expect(matchesRooms('Programmieren')).toBe(false)
  })
})

function scannerBridge(overrides: Partial<ScannerBridge> = {}) {
  const provider = fakeProvider({ '4-031': [2] })
  const bridge: ScannerBridge = {
    status: async () => 'ready',
    check: provider.query,
    book: async () => ({ status: 'booked' }),
    sleep: () => new Promise((resolve) => setTimeout(resolve, 0)),
    now: () => at('07:00') * 1000,
    today: () => day,
    ...overrides,
  }
  return { bridge, provider }
}

describe('background scanner', () => {
  it('scans the shown day first, then the rest of the two weeks, and only refreshes while open', () => {
    const days = Array.from({ length: 14 }, (_, index) => `2026-10-${String(index + 5).padStart(2, '0')}`)
    const result = { grid: {}, checkedAt: 0, end: 'done' as const }
    expect(nextDay({ days: {} }, days, days[3], true, 0)).toBe(days[3])
    expect(nextDay({ days: { [days[3]]: result } }, days, days[3], true, 0)).toBe(days[0])
    const all = Object.fromEntries(days.map((value) => [value, result]))
    expect(nextDay({ days: all }, days, days[3], true, 1000)).toBeNull()
    expect(nextDay({ days: all }, days, days[3], true, TODAY_REFRESH + 1)).toBe(days[0])
    expect(nextDay({ days: all }, days, null, false, 10 * TODAY_REFRESH)).toBeNull()
  })
  it('fills and stores the day, and books only through the bridge', async () => {
    const storage = new Map<string, string>()
    const store = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    } as unknown as Storage
    const book = vi.fn(async () => ({ status: 'booked' as const }))
    const { bridge } = scannerBridge({ book })
    const scanner = createRoomScanner(bridge, store)
    scanner.activate(['4-031'], day)
    await vi.waitFor(() => expect(scanner.getState().days[day]).toBeDefined())
    scanner.stop()
    expect(scanner.getState().days[day].grid['4-031'][2]).toBe('busy')
    expect(scanner.getState().days[day].grid['4-031'][3]).toBe('free')
    const offer = { room: '4-031', from: at('09:30'), duration: 60 }
    expect(await scanner.book(offer, day)).toEqual({ status: 'booked' })
    expect(book).toHaveBeenCalledWith(offer)
    expect(scanner.getState().mine).toEqual([offer])
    expect(scanner.getState().days[day].grid['4-031'].slice(3, 5)).toEqual(['busy', 'busy'])
    const restored = createRoomScanner(bridge, store)
    expect(restored.getState().mine).toEqual([offer])
    expect(restored.getState().days[day].grid['4-031'][2]).toBe('busy')
  })
  it('skips a closed day without pausing once other days were clear', async () => {
    const check = vi.fn(async (input: BookingSelection) =>
      input.day === '2026-10-06'
        ? ({ status: 'unknown', reason: 'page' } as RoomAvailability)
        : fakeProvider({}).query(input),
    )
    const scanner = createRoomScanner(scannerBridge({ check }).bridge)
    scanner.activate(['4-033', '4-034'], day)
    await vi.waitFor(() => expect(scanner.getState().days['2026-10-07']).toBeDefined())
    scanner.stop()
    expect(scanner.getState().days['2026-10-06'].end).toBe('partial')
    expect(scanner.getState().problem).toBeNull()
  })
  it('stops a day after six unclear answers without any clear one and waits for a manual refresh', async () => {
    const check = vi.fn(async () => ({ status: 'unknown' as const, reason: 'page', hint: ['Maximal zwei Stunden'] }))
    const scanner = createRoomScanner(scannerBridge({ check }).bridge)
    scanner.activate(['4-031', '4-033', '5-U11a'], day)
    await vi.waitFor(() => expect(scanner.getState().problem).toBe('unclear'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(check).toHaveBeenCalledTimes(6)
    expect(scanner.getState().days[day]).toMatchObject({ end: 'partial', hints: ['Maximal zwei Stunden'] })
    scanner.stop()
  })
  it('asks for two people, the provider’s minimum, and stops a day the user already booked', async () => {
    const check = vi.fn(async (input: BookingSelection) =>
      input.day === day ? ({ status: 'day-limit' } as RoomAvailability) : fakeProvider({}).query(input),
    )
    const scanner = createRoomScanner(scannerBridge({ check }).bridge)
    scanner.activate(['4-033', '4-034'], day)
    await vi.waitFor(() => expect(scanner.getState().days['2026-10-06']).toBeDefined())
    scanner.stop()
    expect(check.mock.calls.every(([input]) => input.persons === 2)).toBe(true)
    expect(check.mock.calls.filter(([input]) => input.day === day)).toHaveLength(1)
    expect(scanner.getState().days[day].end).toBe('day-limit')
  })
  it('counts why answers stayed unclear and keeps the native error code of a failure', async () => {
    const unclear = createRoomScanner(
      scannerBridge({ check: async () => ({ status: 'unknown', reason: 'page' }) }).bridge,
    )
    unclear.activate(['4-031'], day)
    await vi.waitFor(() => expect(unclear.getState().days[day]).toBeDefined())
    unclear.stop()
    expect(unclear.getState().days[day].unclear).toEqual({ page: 5 })
    expect(unclear.getState().days[day].grid['4-031'].every((slot) => slot === 'unknown')).toBe(true)
    const failing = createRoomScanner(
      scannerBridge({
        check: async () => {
          throw new Error('booking-check-timeout')
        },
      }).bridge,
    )
    failing.activate(['4-031'], day)
    await vi.waitFor(() => expect(failing.getState().problem).toBe('failed'))
    failing.stop()
    expect(failing.getState().problemCode).toBe('booking-check-timeout')
  })
  it('waits for a signed-in window and reports a lost session', async () => {
    const status = vi.fn(async () => 'login-required' as const)
    const check = vi.fn()
    const scanner = createRoomScanner(scannerBridge({ status, check }).bridge)
    scanner.activate(['4-031'], day)
    await vi.waitFor(() => expect(scanner.getState().session).toBe('login-required'))
    scanner.stop()
    expect(check).not.toHaveBeenCalled()
    const lost = createRoomScanner(scannerBridge({ check: async () => ({ status: 'login-required' }) }).bridge)
    lost.activate(['4-031'], day)
    await vi.waitFor(() => expect(lost.getState().problem).toBe('login-required'))
    lost.stop()
  })
})

function fictionalOffer(room = '4-031', epoch = at('09:00'), seconds = 5400) {
  return `<h1>Raumbuchung am 05.10. 09:00 für 1:30 h</h1><p>Der Raum <a href="/raumplan/room/${room}">${room}</a> steht zur Verfügung.</p>
    <a class="btn btn-primary" href="/raumbuchung/buchen/${room}/?from=${epoch}&duration=${seconds}">Raum verbindlich buchen</a>
    <input type="hidden" name="_token" value="fictional-secret"><script>window.bookingScriptExecuted = true</script>`
}

function fictionalRefusal(rows = '') {
  return `<h1>Raumbuchung am 05.10. 09:00 für 1:30 h</h1>
    <p>Leider steht kein Raum für 2 Personen um 09:00 Uhr für 1:30 h zur Verfügung.</p>
    <h3>Alternative Termine</h3><table class="table table-sm"><thead><tr><th>Raum</th><th>Von</th><th>Bis</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>`
}

function alternativeRow(room: string, from: string, to: string, epoch: number, seconds: number) {
  return `<tr><td><a href="https://meine-dienste.hs-coburg.de/raumplan/room/${room}">${room}</a></td><td>${from}</td><td>${to}</td>
    <td><a href="https://meine-dienste.hs-coburg.de/raumbuchung/buchen/${room}?from=${epoch}&duration=${seconds}">buchen &raquo;</a></td></tr>`
}

function scriptContext(source: string, html: string, input: unknown) {
  const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async (url: string) => {
    const response = new Response(html, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } })
    Object.defineProperty(response, 'url', { value: url })
    return response
  })
  const state: Record<string, unknown> = {}
  const location = { origin: 'https://meine-dienste.hs-coburg.de', pathname: '/raumbuchung' }
  const page = new DOMParser().parseFromString('<h1>Raumbuchung</h1>', 'text/html')
  const script = new Function('document', 'location', 'window', 'fetch', `return (${source})`)(
    page,
    location,
    state,
    fetch,
  )
  const call = (mode = 'start') => JSON.parse(script(input, 1, mode))
  const result = async () => {
    await vi.waitFor(() => expect(call('poll').status).not.toBe('pending'))
    const value = call('poll')
    call('stop')
    return value
  }
  return { fetch, state, location, call, result }
}

const availabilityContext = (html: string, input = selection) => scriptContext(availabilityScript, html, input)

describe('HAR-verified availability GET with fictional responses', () => {
  it('queries the exact single-room interval once and returns only the verified offer', async () => {
    const context = availabilityContext(fictionalOffer(), { ...selection, room: '4-031' })
    expect(context.call()).toEqual({ status: 'pending' })
    expect(await context.result()).toEqual({
      status: 'offered',
      offer: { room: '4-031', from: at('09:00'), duration: 90 },
      alternatives: [],
    })
    expect(context.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = context.fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url.startsWith('https://meine-dienste.hs-coburg.de/')).toBe(true)
    expect(new URL(url).pathname).toBe('/raumbuchung/raum-buchen/4-031/verfuegbarkeit')
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      capacity: '2',
      date: selection.day,
      time: '32400',
      duration: '5400',
    })
    expect(options).toMatchObject({ method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
    expect(context.state).not.toHaveProperty('bookingScriptExecuted')
    expect(context.state).not.toHaveProperty('__uniosRoomAvailability')
  })
  it('reads a refusal and only the alternatives whose visible times match their links', async () => {
    const rows =
      alternativeRow('4-031', '09:30', '11:00', at('09:30'), 5400) +
      alternativeRow('4-033', '10:00', '11:30', at('10:00'), 5400) +
      alternativeRow('4-034', '12:00', '13:30', at('10:00'), 5400) +
      alternativeRow('4-035', '10:00', '11:30', at('10:00', '2026-10-06'), 5400) +
      alternativeRow('9-999', '10:00', '11:30', at('10:00'), 5400)
    const context = availabilityContext(fictionalRefusal(rows))
    context.call()
    expect(await context.result()).toEqual({
      status: 'unavailable',
      alternatives: [
        { room: '4-031', from: at('09:30'), duration: 90 },
        { room: '4-033', from: at('10:00'), duration: 90 },
      ],
    })
    expect(new URL(context.fetch.mock.calls[0][0]).pathname).toBe('/raumbuchung/kategorie-buchen/8/verfuegbarkeit')
  })
  it('does not accept a refusal for another day or start, and names only the failed check', async () => {
    const context = availabilityContext(fictionalRefusal().replace('05.10. 09:00', '05.10. 09:30'))
    context.call()
    expect(await context.result()).toMatchObject({ status: 'unknown', reason: 'refusal' })
    const page = availabilityContext(
      '<h1>Etwas anderes</h1><div class="alert">Gebucht von person@example.test</div><div class="modal"><div class="modal-body">Maximal zwei Stunden</div></div><p>Privat</p>',
    )
    page.call()
    expect(await page.result()).toEqual({
      status: 'unknown',
      reason: 'page',
      hint: ['Etwas anderes', 'Maximal zwei Stunden'],
    })
  })
  it('recognises the one-booking-per-day notice as its own state', async () => {
    const context = availabilityContext(
      '<div class="modal"><div class="modal-body">Sie dürfen diesen Raum/Raumgruppe maximal 1 pro mal Tag buchen!</div></div>',
    )
    context.call()
    expect(await context.result()).toEqual({ status: 'day-limit' })
  })
  it('distinguishes the fourteen-day restriction from occupancy and returns no raw page data', async () => {
    const context = availabilityContext(
      '<div class="modal">Räume dürfen maximal 14 Tage im voraus gebucht werden</div><input value="fictional-secret">',
    )
    context.call()
    expect(await context.result()).toEqual({ status: 'advance-limit' })
  })
  it('keeps unmatched rooms, years, times, ambiguous offers and oversized responses unknown or failed', async () => {
    const examples = [
      fictionalOffer('4-032'),
      fictionalOffer('4-031', at('09:00', '2027-10-05')),
      fictionalOffer('4-031', at('09:30')),
      fictionalOffer('4-031', at('09:00') + 1),
      fictionalOffer('4-031', at('09:00'), 3600),
      fictionalOffer() + '<p>Der Raum 4-031 steht zur Verfügung.</p>',
      fictionalOffer().replace('/raumbuchung/buchen/4-031/', 'https://evil.test/raumbuchung/buchen/4-031/'),
      '<div class="modal">Keine passenden Räume gefunden</div>',
      'x'.repeat(262145),
    ]
    for (const html of examples) {
      const context = availabilityContext(html, { ...selection, room: '4-031' })
      context.call()
      expect(['unknown', 'failed']).toContain((await context.result()).status)
      expect(context.fetch).toHaveBeenCalledTimes(1)
    }
  })
  it('does not fetch from sign-in pages, invalid selections or unknown rooms', () => {
    for (const change of [
      { room: '../buchen' },
      { day: '2026-02-30' },
      { persons: 0 },
      { duration: 1 },
      { startTime: '07:30' },
    ]) {
      const context = availabilityContext('', { ...selection, ...change })
      expect(context.call()).toEqual({ status: 'failed' })
      expect(context.fetch).not.toHaveBeenCalled()
    }
    const context = availabilityContext('')
    context.location.origin = 'https://login.microsoftonline.com'
    expect(context.call()).toEqual({ status: 'login-required' })
    expect(context.fetch).not.toHaveBeenCalled()
  })
  it('handles sign-in HTML, network errors, redirects and non-HTML without treating them as occupied', async () => {
    const login = availabilityContext('<input type="password">')
    login.call()
    expect(await login.result()).toEqual({ status: 'login-required' })
    const failed = availabilityContext('')
    failed.fetch.mockRejectedValueOnce(new Error('fictional network error'))
    failed.call()
    expect(await failed.result()).toEqual({ status: 'failed' })
    for (const responseCase of [
      { status: 200, url: 'https://login.microsoftonline.com/', type: 'text/html', expected: 'failed' },
      { status: 401, type: 'text/html', expected: 'login-required' },
      { status: 200, type: 'application/json', expected: 'failed' },
    ]) {
      const context = availabilityContext(fictionalOffer())
      context.fetch.mockImplementationOnce(async (url: string) => {
        const response = new Response(fictionalOffer(), {
          status: responseCase.status,
          headers: { 'Content-Type': responseCase.type },
        })
        Object.defineProperty(response, 'url', { value: responseCase.url || url })
        return response
      })
      context.call()
      expect(await context.result()).toEqual({ status: responseCase.expected })
    }
  })
})

const bookingOffer = { room: '4-039', from: at('20:00'), duration: 30 }
const confirmation = (text: string) =>
  `<h1>Bestätigung der Buchung</h1><p>${text}</p><p>Eine Bestätigung wurde an person@example.test gesendet.</p>`

describe('HAR-verified booking GET with fictional responses', () => {
  it('requests the provider’s own booking link once and confirms only the exact reservation', async () => {
    const context = scriptContext(
      bookScript,
      confirmation('Der Raum 4-039 wurde erfolgreich am 05.10.2026 um 20:00 Uhr für 30 min reserviert.'),
      bookingOffer,
    )
    expect(context.call()).toEqual({ status: 'pending' })
    expect(await context.result()).toEqual({ status: 'booked' })
    expect(context.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = context.fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://meine-dienste.hs-coburg.de/raumbuchung/buchen/4-039?from=${at('20:00')}&duration=1800`)
    expect(options).toMatchObject({ method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
    expect(JSON.stringify(context.state)).not.toContain('example.test')
  })
  it('accepts both spellings of whole hours', async () => {
    for (const length of ['1:00 h', '1 h', '60 min']) {
      const context = scriptContext(
        bookScript,
        confirmation(`Der Raum 4-039 wurde erfolgreich am 05.10.2026 um 20:00 Uhr für ${length} reserviert.`),
        { ...bookingOffer, duration: 60 },
      )
      context.call()
      expect(await context.result()).toEqual({ status: 'booked' })
    }
  })
  it('reports anything else as unknown instead of “not booked”', async () => {
    for (const text of [
      'Der Raum 4-038 wurde erfolgreich am 05.10.2026 um 20:00 Uhr für 30 min reserviert.',
      'Der Raum 4-039 wurde erfolgreich am 05.10.2027 um 20:00 Uhr für 30 min reserviert.',
      'Der Raum 4-039 wurde erfolgreich am 05.10.2026 um 20:00 Uhr für 1:30 h reserviert.',
      'Der Raum ist bereits belegt.',
    ]) {
      const context = scriptContext(bookScript, confirmation(text), bookingOffer)
      context.call()
      expect(await context.result()).toEqual({ status: 'unknown' })
    }
    const network = scriptContext(bookScript, '', bookingOffer)
    network.fetch.mockRejectedValueOnce(new Error('fictional network error'))
    network.call()
    expect(await network.result()).toEqual({ status: 'unknown' })
  })
  it('never sends invalid offers or from sign-in pages', () => {
    for (const change of [{ room: '../x' }, { from: at('20:00') + 60 }, { duration: 45 }, { duration: 210 }]) {
      const context = scriptContext(bookScript, '', { ...bookingOffer, ...change })
      expect(context.call()).toEqual({ status: 'failed' })
      expect(context.fetch).not.toHaveBeenCalled()
    }
    const context = scriptContext(bookScript, '', bookingOffer)
    context.location.origin = 'https://evil.test'
    expect(context.call()).toEqual({ status: 'login-required' })
    expect(context.fetch).not.toHaveBeenCalled()
  })
})
