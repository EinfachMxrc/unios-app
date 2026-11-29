// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

type Task = { id: string; title: string; status: string; labels: string[]; subtask_done: number; revision: number }

const campusDay = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' })

async function headers(page: Page) {
  const host = await (await page.request.get('/api/host')).json()
  return { 'X-UniOS-Lease-Generation': String(host.generation) }
}

async function add(page: Page, title: string, fields: Record<string, unknown> = {}) {
  const id = crypto.randomUUID()
  const response = await page.request.post('/api/tasks', {
    headers: await headers(page),
    data: { id, title, ...fields },
  })
  expect(response.status(), await response.text()).toBe(201)
  return id
}

const find = async (page: Page, title: string): Promise<Task | undefined> =>
  (await (await page.request.get('/api/tasks')).json()).tasks.find((task: Task) => task.title === title)

const panel = (page: Page) => page.getByRole('region', { name: 'Meine Aufgaben', exact: true })
const group = (page: Page, name: string) => panel(page).locator(`.task-group[data-group="${name}"]`)
const editButton = (page: Page, title: string) =>
  panel(page).getByRole('button', { name: `„${title}“ bearbeiten`, exact: true })

async function openTasks(page: Page) {
  await page.goto('/deadlines#tasks')
  await expect(panel(page)).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
})

test('the dialog stays open for the next task and keeps the chosen date', async ({ page }) => {
  await openTasks(page)
  await panel(page).getByRole('button', { name: 'Neue Aufgabe', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Neue Aufgabe' })
  const title = dialog.getByRole('textbox', { name: 'Titel' })
  await expect(title).toBeFocused()
  await title.fill('Erste Dialogaufgabe')
  await dialog.getByRole('button', { name: 'Heute', exact: true }).click()
  await title.press('Enter')
  await expect(dialog.getByRole('status')).toContainText('„Erste Dialogaufgabe“ ist angelegt')
  await expect(title).toHaveValue('')
  await expect(title).toBeFocused()
  await title.fill('Zweite Dialogaufgabe')
  await title.press('Enter')
  await expect(dialog.getByRole('status')).toContainText('Zweite Dialogaufgabe')
  await dialog.getByRole('button', { name: 'Fertig', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(group(page, 'today')).toContainText('Erste Dialogaufgabe')
  await expect(group(page, 'today')).toContainText('Zweite Dialogaufgabe')
})

test('tasks are grouped by due date with the time left, and J and K page through them', async ({ page }) => {
  await add(page, 'Längst fällig', { due_on: campusDay(-3) })
  await add(page, 'Diese Woche', { due_on: campusDay(4) })
  await add(page, 'Weit weg', { due_on: campusDay(30) })
  await openTasks(page)
  await expect(group(page, 'overdue').locator('.task-due[data-tone="overdue"]')).toHaveText('3 Tage überfällig')
  await expect(group(page, 'today').locator('.task-due').first()).toHaveAttribute('data-tone', 'today')
  await expect(group(page, 'week')).toContainText('In 4 Tagen')
  await expect(group(page, 'later')).toContainText('Weit weg')

  // In the list, J moves the focus to the next task and K back.
  await page.locator('body').click({ position: { x: 5, y: 500 } })
  await page.keyboard.press('j')
  await expect(editButton(page, 'Längst fällig')).toBeFocused()
  await page.keyboard.press('j')
  await expect(editButton(page, 'Erste Dialogaufgabe')).toBeFocused()
  await page.keyboard.press('k')
  await expect(editButton(page, 'Längst fällig')).toBeFocused()

  // In the drawer they show the neighbours and keep what was typed.
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Aufgabe bearbeiten' })
  const title = drawer.getByRole('textbox', { name: 'Titel' })
  await expect(title).toHaveValue('Längst fällig')
  await drawer.getByRole('textbox', { name: 'Notizen' }).fill('Beim Blättern gespeichert')
  await drawer.getByRole('button', { name: 'Nächste Aufgabe (J)' }).click()
  await expect(title).toHaveValue('Erste Dialogaufgabe')
  await drawer.focus()
  await page.keyboard.press('k')
  await expect(title).toHaveValue('Längst fällig')
  await expect(drawer.getByRole('textbox', { name: 'Notizen' })).toHaveValue('Beim Blättern gespeichert')
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
})

test('subtasks show progress, and a trashed parent comes back with them', async ({ page }) => {
  await add(page, 'Hausarbeit schreiben', { due_on: campusDay(5) })
  await openTasks(page)
  await editButton(page, 'Hausarbeit schreiben').click()
  const drawer = page.getByRole('dialog', { name: 'Aufgabe bearbeiten' })
  const input = drawer.getByRole('textbox', { name: 'Unteraufgabe hinzufügen' })
  await input.fill('Gliederung')
  await input.press('Enter')
  await expect(input).toHaveValue('')
  await input.fill('Quellen')
  await input.press('Enter')
  await expect(drawer.getByRole('button', { name: '„Quellen“ bearbeiten' })).toBeVisible()
  // Open, in progress, done: two steps.
  const status = drawer.getByRole('button', { name: /^„Gliederung“:/ })
  await status.click()
  // The label also names the next state, so wait for the current one.
  await expect(status).toHaveAccessibleName(/: In Arbeit\./)
  await status.click()
  await expect(drawer.getByText('1 von 2 Unteraufgaben erledigt')).toBeAttached()
  await drawer.getByRole('button', { name: 'Abbrechen' }).click()

  await panel(page).getByRole('button', { name: 'Unteraufgaben von „Hausarbeit schreiben“ zeigen' }).click()
  await expect(editButton(page, 'Gliederung')).toBeVisible()
  await editButton(page, 'Hausarbeit schreiben').click()
  await drawer.getByRole('button', { name: 'In den Papierkorb', exact: true }).click()
  await expect(editButton(page, 'Hausarbeit schreiben')).toHaveCount(0)
  await panel(page).getByRole('button', { name: 'Rückgängig' }).click()
  await expect(editButton(page, 'Hausarbeit schreiben')).toBeVisible()
  expect((await find(page, 'Quellen'))?.status).toBe('open')
})

test('dragging a card on the board changes the status, and so does the keyboard', async ({ page }) => {
  await add(page, 'Karte ziehen')
  await openTasks(page)
  await panel(page).getByRole('button', { name: 'Board', exact: true }).click()
  const column = (name: string) => panel(page).getByRole('region', { name, exact: true })
  const card = column('Offen').locator('.task-card', { hasText: 'Karte ziehen' })
  await card.scrollIntoViewIfNeeded()
  const from = (await card.boundingBox())!
  const to = (await column('In Arbeit').boundingBox())!
  await page.mouse.move(from.x + 30, from.y + 12)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 60, { steps: 10 })
  await page.mouse.up()
  const moved = column('In Arbeit').getByRole('button', { name: '„Karte ziehen“ bearbeiten' })
  await expect(moved).toBeVisible()
  await expect.poll(async () => (await find(page, 'Karte ziehen'))?.status).toBe('doing')
  // The release does not open the card.
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await moved.focus()
  await page.keyboard.press('Shift+ArrowRight')
  const done = column('Erledigt').getByRole('button', { name: '„Karte ziehen“ bearbeiten' })
  await expect(done).toBeFocused()
  await expect.poll(async () => (await find(page, 'Karte ziehen'))?.status).toBe('done')
})

test('filters are saved as a view and appear under the collections', async ({ page }) => {
  await add(page, 'Altklausur rechnen', { labels: ['Prüfung'] })
  await add(page, 'Einkaufen')
  await openTasks(page)
  await panel(page).getByRole('combobox', { name: 'Nach Label' }).selectOption('Prüfung')
  await expect(editButton(page, 'Einkaufen')).toHaveCount(0)
  await panel(page).getByRole('button', { name: 'Als Ansicht speichern' }).click()
  await panel(page).getByRole('textbox', { name: 'Name der Ansicht' }).fill('Nur Prüfung')
  await panel(page).getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(panel(page).getByRole('button', { name: 'Nur Prüfung' })).toHaveAttribute('aria-pressed', 'true')
  await panel(page).getByRole('button', { name: 'Alle Aufgaben' }).click()
  await expect(editButton(page, 'Einkaufen')).toBeVisible()
  await page.reload()
  await panel(page).getByRole('button', { name: 'Nur Prüfung' }).click()
  await expect(editButton(page, 'Altklausur rechnen')).toBeVisible()
  await expect(editButton(page, 'Einkaufen')).toHaveCount(0)

  await page.goto('/collections')
  await page
    .locator('.collections-sidebar')
    .getByRole('button', { name: /^Nur Prüfung/ })
    .click()
  await page.getByRole('link', { name: 'Altklausur rechnen' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Aufgabe bearbeiten' }).getByRole('textbox', { name: 'Titel' }),
  ).toHaveValue('Altklausur rechnen')
})

test('on a phone nothing scrolls sideways and cards move through a list', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: 'de-DE',
  })
  const page = await context.newPage()
  await add(page, 'Unterwegs erledigen', { due_on: campusDay(1) })
  await openTasks(page)
  const width = () => page.evaluate(() => document.documentElement.scrollWidth)
  expect(await width()).toBeLessThanOrEqual(390)
  await panel(page).getByRole('button', { name: 'Board', exact: true }).click()
  const move = panel(page).getByRole('combobox', { name: 'Status von „Unterwegs erledigen“' })
  expect((await move.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await move.selectOption('doing')
  await expect.poll(async () => (await find(page, 'Unterwegs erledigen'))?.status).toBe('doing')
  expect(await width()).toBeLessThanOrEqual(390)
  await context.close()
})
