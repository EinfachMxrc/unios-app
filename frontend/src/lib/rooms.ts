// SPDX-License-Identifier: AGPL-3.0-or-later
import { activeIntlLocale } from '@/api'

export type RoomConfig = { url: string | null; rooms: string[]; start_times: string[]; durations: number[] }
export type BookingSelection = { day: string; persons: number; startTime: string; duration: number; room: string }
/** One room, a start in Unix seconds and a duration in minutes, exactly as the provider linked it. */
export type RoomOffer = { room: string; from: number; duration: number }
export type RoomAvailability =
  | { status: 'offered'; offer: RoomOffer; alternatives: RoomOffer[] }
  | { status: 'unavailable'; alternatives: RoomOffer[] }
  | { status: 'unknown'; reason?: string; hint?: string[] }
  | { status: 'advance-limit' | 'day-limit' | 'login-required' | 'failed'; reason?: string }
export type BookingResult = { status: 'booked' | 'unknown' | 'failed' | 'login-required' }
export type BookingSession = 'closed' | 'login-required' | 'ready'

/** pending: not asked yet; free/busy come from the provider; unknown: the answer was unclear; past: never asked. */
export type SlotState = 'pending' | 'unknown' | 'free' | 'busy' | 'past'
export type RoomGrid = Record<string, SlotState[]>

export const FIRST_SLOT = 8 * 60
export const SLOT_COUNT = 28
export const SLOT_MINUTES = 30
/** The provider accepts at most three hours per request. */
export const MAX_BLOCK = 6
export const BOOKING_DAYS = 14
/** The provider accepts these rooms only for at least two people (confirmed by the user). */
export const MIN_PERSONS = 2
const TIMEZONE = 'Europe/Berlin'

export function slotTime(index: number): string {
  const minutes = FIRST_SLOT + index * SLOT_MINUTES
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

const berlinParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Day and minutes since midnight of a Unix timestamp on the campus clock. */
export function berlinLocal(epoch: number): { day: string; minutes: number } {
  const parts = berlinParts.formatToParts(new Date(epoch * 1000))
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return {
    day: `${value('year')}-${value('month')}-${value('day')}`,
    minutes: Number(value('hour')) * 60 + Number(value('minute')),
  }
}

/** Unix timestamp of a campus-clock day and time, including summer time. */
export function berlinEpoch(day: string, minutes: number): number {
  const [year, month, date] = day.split('-').map(Number)
  const naive = Date.UTC(year, month - 1, date, 0, minutes) / 1000
  let epoch = naive
  for (let round = 0; round < 2; round++) {
    const local = berlinLocal(epoch)
    const [y, m, d] = local.day.split('-').map(Number)
    epoch = naive - (Date.UTC(y, m - 1, d, 0, local.minutes) / 1000 - epoch)
  }
  return epoch
}

/** Slots of one day covered by an offer; null when the offer lies elsewhere or off the half-hour grid. */
export function offerSlots(offer: RoomOffer, day: string): { start: number; count: number } | null {
  const local = berlinLocal(offer.from)
  const start = (local.minutes - FIRST_SLOT) / SLOT_MINUTES
  const count = offer.duration / SLOT_MINUTES
  if (local.day !== day || !Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1) return null
  if (start + count > SLOT_COUNT) return null
  return { start, count }
}

export function emptyGrid(rooms: string[], day: string, now: number): RoomGrid {
  const grid: RoomGrid = {}
  for (const room of rooms) {
    grid[room] = Array.from({ length: SLOT_COUNT }, (_, index) =>
      berlinEpoch(day, FIRST_SLOT + index * SLOT_MINUTES) < now ? 'past' : 'pending',
    )
  }
  return grid
}

/** Marks every slot the provider itself offered for that day as free. */
export function applyOffers(grid: RoomGrid, offers: RoomOffer[], day: string) {
  for (const offer of offers) {
    const slots = grid[offer.room]
    const range = slots && offerSlots(offer, day)
    if (!range) continue
    for (let index = range.start; index < range.start + range.count; index++)
      if (slots[index] !== 'past') slots[index] = 'free'
  }
}

export type ScanEnd = 'done' | 'advance-limit' | 'day-limit' | 'login-required' | 'failed' | 'stopped' | 'unclear'
export type ScanContext = {
  day: string
  persons: number
  query: (selection: BookingSelection) => Promise<RoomAvailability>
  stopped: () => boolean
  changed?: () => void
}

/**
 * Fills one room's day with as few requests as possible: three-hour blocks first,
 * halving only refused blocks. A refused block contains at least one occupied slot,
 * so when its first half turns out free, a single remaining slot is occupied without asking.
 */
export async function scanRoom(grid: RoomGrid, room: string, context: ScanContext): Promise<ScanEnd> {
  const slots = grid[room]
  let end: ScanEnd = 'done'
  const open = (start: number, count: number) => slots.slice(start, start + count).some((slot) => slot === 'pending')
  const allFree = (start: number, count: number) => slots.slice(start, start + count).every((slot) => slot === 'free')
  async function resolve(start: number, count: number, containsBusy: boolean): Promise<void> {
    if (end !== 'done' || !open(start, count)) return
    if (containsBusy && count === 1) {
      slots[start] = 'busy'
      context.changed?.()
      return
    }
    if (context.stopped()) {
      end = 'stopped'
      return
    }
    const result = await context.query({
      day: context.day,
      persons: context.persons,
      startTime: slotTime(start),
      duration: count * SLOT_MINUTES,
      room,
    })
    if (result.status === 'offered' || result.status === 'unavailable') {
      applyOffers(grid, result.alternatives, context.day)
      if (result.status === 'offered') applyOffers(grid, [result.offer], context.day)
      else if (count === 1) slots[start] = 'busy'
      context.changed?.()
      if (result.status === 'offered' || count === 1) return
      const half = Math.ceil(count / 2)
      await resolve(start, half, false)
      await resolve(start + half, count - half, allFree(start, half))
      return
    }
    // An unclear answer stays unknown; splitting it would only repeat the same question.
    if (result.status !== 'unknown') {
      end = result.status
      return
    }
    for (let index = start; index < start + count; index++) if (slots[index] === 'pending') slots[index] = 'unknown'
    context.changed?.()
  }
  // Blocks start after the past part of today and never cross the 22:00 end of the grid.
  const first = slots.findIndex((slot) => slot !== 'past')
  if (first < 0) return 'done'
  for (let start = first; start < SLOT_COUNT && end === 'done'; start += MAX_BLOCK)
    await resolve(start, Math.min(MAX_BLOCK, SLOT_COUNT - start), false)
  return end
}

/** Longest run of free slots from a start, capped at the three-hour booking limit. */
export function freeRun(slots: SlotState[], start: number): number {
  let count = 0
  while (count < MAX_BLOCK && slots[start + count] === 'free') count++
  return count
}

export function bookingDays(today: string): string[] {
  return Array.from({ length: BOOKING_DAYS }, (_, index) => shiftDay(today, index))
}

export function shiftDay(day: string, amount: number): string {
  const value = new Date(`${day}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + amount)
  return value.toISOString().slice(0, 10)
}

export function matchesRooms(query: string): boolean {
  return /\b(raum|räume|raumbuchung|raumreservierung|arbeitsraum|arbeitsräume|room|rooms|booking)\b/i.test(query.trim())
}

export function roomDay(day: string): string {
  return new Intl.DateTimeFormat(activeIntlLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`))
}

export function roomDayShort(day: string): { weekday: string; date: string } {
  const value = new Date(`${day}T12:00:00Z`)
  const locale = activeIntlLocale()
  return {
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(value),
    date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(value),
  }
}
