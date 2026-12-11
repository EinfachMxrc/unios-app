// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

type Selection = { room: string; day: string; persons: number; startTime: string; duration: number }
type Offer = { room: string; from: number; duration: number }

test.beforeEach(async ({ page }) => {
  await page.route('**/api/rooms/config', (route) =>
    route.fulfill({
      json: {
        url: 'https://meine-dienste.hs-coburg.de/raumbuchung',
        rooms: ['4-031', '4-033', '5-U11a'],
        start_times: ['08:00', '08:30'],
        durations: [30, 60],
      },
    }),
  )
})

/** A fictional room booking behind the desktop bridge. October 2026 is summer time (UTC+2). */
async function fakeDesktop(page: Page, options: { signedIn?: boolean } = {}) {
  await page.addInitScript((signedIn) => {
    const target = window as Window & {
      __TAURI_INTERNALS__?: unknown
      roomCalls?: { command: string; args: unknown }[]
      roomSession?: string
      roomTaken?: boolean
    }
    const occupied: Record<string, string[]> = { '4-031': ['09:00', '09:30'] }
    const epoch = (day: string, time: string) => {
      const [year, month, date] = day.split('-').map(Number)
      const [hour, minute] = time.split(':').map(Number)
      return Date.UTC(year, month - 1, date, hour, minute) / 1000 - 7200
    }
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
    target.roomCalls = []
    target.roomSession = signedIn ? 'ready' : 'closed'
    target.__TAURI_INTERNALS__ = {
      invoke: async (command: string, args: { selection?: Selection; offer?: Offer }) => {
        if (command.includes('room')) target.roomCalls!.push({ command, args })
        if (command === 'room_booking_status') return target.roomSession
        if (command === 'open_room_booking') {
          target.roomSession = 'ready'
          return null
        }
        if (command === 'book_room') return { status: 'booked' }
        if (command !== 'check_room_availability' || !args.selection) return null
        const selection = args.selection
        if (selection.day >= '2026-10-17') return { status: 'advance-limit' }
        if (selection.day === '2026-10-06') return { status: 'day-limit' }
        if (selection.room === '5-U11a') return { status: 'unknown' }
        const start = minutes(selection.startTime)
        const taken =
          target.roomTaken ||
          (occupied[selection.room] ?? []).some(
            (time) => minutes(time) >= start && minutes(time) < start + selection.duration,
          )
        if (taken) return { status: 'unavailable', alternatives: [] }
        return {
          status: 'offered',
          offer: {
            room: selection.room,
            from: epoch(selection.day, selection.startTime),
            duration: selection.duration,
          },
          alternatives: [],
        }
      },
    }
  }, options.signedIn ?? false)
}

const cell = (page: Page, room: string, from: string, to: string, state: string) =>
  page.getByLabel(`${room}, ${from}–${to}: ${state}`, { exact: true })

const calls = (page: Page, command: string) =>
  page.evaluate(
    (name) =>
      (window as Window & { roomCalls?: { command: string; args: unknown }[] }).roomCalls!.filter(
        (call) => call.command === name,
      ),
    command,
  )

test('room booking is discoverable and a browser only opens the official source', async ({ page }) => {
  await page.goto('/more')
  await page.getByRole('link', { name: 'Räume & Buchung', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Räume & Buchung' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Raumbuchung öffnen', exact: true })).toHaveAttribute(
    'href',
    'https://meine-dienste.hs-coburg.de/raumbuchung',
  )
  await expect(page.locator('.room-grid')).toHaveCount(0)
  await page.goto('/search?q=Raumbuchung')
  await page.getByRole('link', { name: 'Räume & Buchung' }).click()
  await expect(page).toHaveURL(/\/rooms$/)
})

test('an unsupported university has no guessed room service', async ({ page }) => {
  await page.route('**/api/rooms/config', (route) =>
    route.fulfill({ json: { url: null, rooms: [], start_times: [], durations: [] } }),
  )
  await page.goto('/rooms')
  await expect(page.getByText('Für deine Hochschule ist noch keine geprüfte Raumbuchung eingerichtet.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Raumbuchung öffnen', exact: true })).toHaveCount(0)
})

test('the overview fills itself after sign-in and books a free slot', async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date('2026-10-05T06:00:00Z') })
  await fakeDesktop(page)
  await page.goto('/rooms')
  await expect(page.getByText('Melde dich einmal im Hochschulfenster an.', { exact: false })).toBeVisible()
  await expect(cell(page, '4-031', '09:00', '09:30', 'noch nicht geprüft')).toBeVisible()
  expect(await calls(page, 'check_room_availability')).toHaveLength(0)

  await page.getByRole('button', { name: 'Bei der Hochschule anmelden' }).click()
  await page.clock.fastForward(3500)
  await expect(cell(page, '4-031', '09:00', '09:30', 'belegt')).toBeVisible()
  await expect(cell(page, '4-031', '09:30', '10:00', 'belegt')).toBeVisible()
  await expect(cell(page, '4-031', '10:00', '10:30', 'frei')).toBeVisible()
  await expect(cell(page, '5-U11a', '08:30', '09:00', 'unklar')).toBeVisible()
  await expect(page.getByText(/^Stand /)).toBeVisible()
  const checks = (await calls(page, 'check_room_availability')) as { args: { selection: Selection } }[]
  expect(checks.every(({ args }) => args.selection.duration <= 180)).toBe(true)
  // The provider requires at least two people per room.
  expect(checks.every(({ args }) => args.selection.persons === 2)).toBe(true)

  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      localStorage.setItem('unios-theme', value)
      document.documentElement.classList.toggle('dark', value === 'dark')
    }, theme)
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.screenshot({
        path: testInfo.outputPath(`rooms-${theme}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      })
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await cell(page, '4-033', '10:00', '10:30', 'frei').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Raum 4-033 buchen' })).toBeVisible()
  await dialog.getByLabel('Dauer').selectOption({ label: '10:00–11:00 · 60 min' })
  expect(await calls(page, 'book_room')).toHaveLength(0)
  await dialog.getByRole('button', { name: 'Verbindlich buchen' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Gebucht: 4-033' })).toBeVisible()
  const booked = (await calls(page, 'book_room')) as { args: { offer: Offer } }[]
  expect(booked.map(({ args }) => args.offer)).toEqual([
    { room: '4-033', from: Date.parse('2026-10-05T08:00:00Z') / 1000, duration: 60 },
  ])
  const lastCheck = ((await calls(page, 'check_room_availability')) as { args: { selection: Selection } }[]).at(-1)!
  expect(lastCheck.args.selection).toEqual({
    day: '2026-10-05',
    persons: 2,
    startTime: '10:00',
    duration: 60,
    room: '4-033',
  })
  await expect(cell(page, '4-033', '10:00', '10:30', 'deine Buchung')).toBeVisible()
  await expect(cell(page, '4-033', '10:30', '11:00', 'deine Buchung')).toBeVisible()
})

test('a slot taken meanwhile is not booked; own-booking days and days beyond two weeks are explained', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-10-05T06:00:00Z') })
  await fakeDesktop(page, { signedIn: true })
  await page.goto('/rooms')
  await expect(cell(page, '4-031', '10:00', '10:30', 'frei')).toBeVisible()
  await page.evaluate(() => {
    ;(window as Window & { roomTaken?: boolean }).roomTaken = true
  })
  await cell(page, '4-031', '10:00', '10:30', 'frei').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Verbindlich buchen' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'nicht mehr frei' })).toBeVisible()
  expect(await calls(page, 'book_room')).toHaveLength(0)

  await page.getByRole('navigation', { name: 'Tag wählen' }).getByRole('button').nth(1).click()
  await expect(page.getByText('An diesem Tag hast du schon einen Arbeitsraum gebucht.', { exact: false })).toBeVisible()
  await page.getByRole('navigation', { name: 'Tag wählen' }).getByRole('button').last().click()
  await expect(page.getByText('höchstens 14 Tage im Voraus', { exact: false })).toBeVisible()
})

test('a lost sign-in stops the overview instead of marking rooms as booked', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-05T06:00:00Z') })
  await fakeDesktop(page, { signedIn: true })
  await page.addInitScript(() => {
    const target = window as Window & { __TAURI_INTERNALS__?: { invoke: (...args: never[]) => Promise<unknown> } }
    const original = target.__TAURI_INTERNALS__!.invoke
    target.__TAURI_INTERNALS__!.invoke = async (...args: never[]) => {
      if ((args[0] as string) === 'check_room_availability') return { status: 'login-required' }
      return original(...args)
    }
  })
  await page.goto('/rooms')
  await expect(
    page.getByText('Die Anmeldung bei der Hochschule fehlt oder ist abgelaufen.', { exact: false }),
  ).toBeVisible()
  await expect(page.locator('.room-grid td.is-busy')).toHaveCount(0)
  await expect(page.locator('.room-grid td.is-free')).toHaveCount(0)
})
