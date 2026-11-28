// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from './fixtures'
import { calendarNow, calendarStatus, calendarEvents, calendarDeadlines, calendarOverview } from './calendar-fixtures'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(calendarNow) })
  await page.route('**/api/timetable/status', (route) => route.fulfill({ json: calendarStatus }))
  await page.route('**/api/timetable/events?**', (route) => {
    const start = new URL(route.request().url()).searchParams.get('day')!
    const end = new Date(`${start}T00:00:00Z`)
    end.setUTCDate(end.getUTCDate() + 7)
    return route.fulfill({
      json: calendarEvents.filter(
        (event) =>
          event.starts_at.slice(0, 10) >= start && event.starts_at.slice(0, 10) < end.toISOString().slice(0, 10),
      ),
    })
  })
  await page.route('**/api/deadlines', (route) => route.fulfill({ json: calendarDeadlines }))
  await page.route('**/api/deadlines/overview', (route) => route.fulfill({ json: calendarOverview }))
})

test('work week places overlaps side by side, opens event details with keyboard and restores focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/calendar')
  const schedule = page.locator('#timetable')
  await expect(schedule.getByRole('button', { name: 'Arbeitswoche', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(schedule.locator('.calendar-toolbar-range')).toContainText(/5\.\s?–\s?9\. Oktober 2026/)
  await expect(schedule.locator('.calendar-toolbar-range')).toContainText('KW 41')
  const lecture = schedule.getByTestId('timetable-event-9004'),
    overlap = schedule.getByTestId('timetable-event-9005')
  await expect(lecture).toBeVisible()
  await expect(overlap).toBeVisible()
  const a = (await lecture.boundingBox())!,
    b = (await overlap.boundingBox())!
  expect(a.x + a.width).toBeLessThanOrEqual(b.x)
  const trigger = lecture.getByRole('button')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('R101, Fictional Campus')
  await expect(page.getByRole('dialog')).toContainText('10:00')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('day navigation crosses a week boundary, remembers the view and returns to today', async ({ page }) => {
  await page.goto('/calendar')
  const schedule = page.locator('#timetable')
  await schedule.getByRole('button', { name: 'Tag', exact: true }).click()
  await schedule.getByRole('button', { name: /Sonntag, 11\. Oktober 2026$/ }).click()
  await schedule.getByRole('button', { name: 'Nächster Tag', exact: true }).click()
  await expect(schedule.locator('.calendar-toolbar-range')).toContainText('12. Oktober')
  await page.goto('/courses')
  await page.goBack()
  await expect(schedule.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(schedule.locator('.calendar-toolbar-range')).toContainText('12. Oktober')
  await schedule.getByRole('button', { name: 'Heute', exact: true }).click()
  await expect(schedule.getByTestId('timetable-event-9004')).toBeVisible()
})

test('mobile selects one readable day with arrow keys and offers the full week as a list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/calendar')
  const schedule = page.locator('#timetable')
  await expect(schedule.locator('article')).toHaveCount(3)
  const wednesday = schedule.getByRole('button', { name: /Mittwoch, 7\. Oktober 2026$/ })
  await wednesday.focus()
  await page.keyboard.press('ArrowRight')
  await expect(schedule.getByRole('button', { name: /Donnerstag, 8\. Oktober 2026$/ })).toBeFocused()
  await expect(schedule.locator('article')).toHaveCount(1)
  await expect(schedule.locator('article')).toContainText('English Workshop')
  await schedule.getByRole('button', { name: 'Woche', exact: true }).click()
  await expect(schedule.locator('article')).toHaveCount(9)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('month keeps every due date reachable on mobile and moves across months with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/calendar')
  const schedule = page.locator('#timetable')
  await schedule.getByRole('button', { name: 'Monat', exact: true }).click()
  const month = schedule.getByRole('group', { name: 'Monatsansicht', exact: true })
  const agenda = schedule.locator('.calendar-agenda')
  await expect(agenda.getByRole('button', { name: /^Frist:/ })).toHaveCount(3)
  await expect(agenda).toContainText('Mathematik Übungsblatt')
  await expect(agenda).toContainText('23:59')
  await month.getByRole('button', { name: 'Samstag, 31. Oktober 2026', exact: true }).click()
  await page.keyboard.press('ArrowRight')
  await expect(schedule.locator('.calendar-toolbar-range')).toContainText('November 2026')
  await expect(month.getByRole('button', { name: 'Sonntag, 1. November 2026', exact: true })).toBeFocused()
  await schedule.getByRole('button', { name: 'Heute', exact: true }).click()
  await expect(agenda.getByRole('button', { name: /^Frist:/ })).toHaveCount(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('one head line offers today, arrows, the week and four views, also by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/calendar')
  const schedule = page.locator('#timetable')
  const range = schedule.locator('.calendar-toolbar-range')
  await expect(range).toContainText('KW 41')
  await expect(schedule.getByRole('group', { name: 'Fristen', exact: true }).getByRole('button')).toHaveCount(3)
  await page.keyboard.press('ArrowRight')
  await expect(range).toContainText('KW 42')
  await page.keyboard.press('t')
  await expect(range).toContainText('KW 41')
  for (const [key, view] of [
    ['1', 'Tag'],
    ['3', 'Woche'],
    ['4', 'Monat'],
    ['2', 'Arbeitswoche'],
  ]) {
    await page.keyboard.press(key)
    await expect(schedule.getByRole('button', { name: view, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  await page.keyboard.press('4')
  await expect(range).toContainText('Oktober 2026')
  await page.reload()
  await expect(schedule.getByRole('button', { name: 'Monat', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await schedule.getByRole('button', { name: /^Frist: Digitale Systeme Übung/ }).click()
  await expect(page.getByRole('dialog', { name: 'Schnellansicht' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('c')
  const editor = page.getByRole('dialog')
  await expect(editor.getByLabel(/Titel/)).toBeFocused()
  await page.keyboard.type('t4')
  await expect(editor.getByLabel(/Titel/)).toHaveValue('t4')
  await expect(schedule.getByRole('button', { name: 'Monat', exact: true, includeHidden: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
