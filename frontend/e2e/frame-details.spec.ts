// SPDX-License-Identifier: AGPL-3.0-or-later

import { screenshotPath } from './artifacts'
import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/__test__/reset')).ok()).toBeTruthy()
  await page.setViewportSize({ width: 1440, height: 900 })
})

async function createTask(page: Page, title: string, dueToday = true) {
  const id = crypto.randomUUID()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date())
  const response = await page.request.post('/api/tasks', {
    data: { id, title, due_on: dueToday ? today : null },
  })
  expect(response.ok()).toBeTruthy()
  return id
}

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('Die ausgeblendete Seitenleiste gleitet am linken Rand herein und lässt sich anheften', async ({ page }) => {
  await page.goto('/notes')
  await page.getByRole('button', { name: 'Seitenleiste ausblenden' }).click()
  const sidebar = page.locator('.app-sidebar')
  await expect(sidebar).toBeHidden()
  await page.mouse.move(700, 400)
  await page.mouse.move(2, 420, { steps: 5 })
  await expect(sidebar).toBeVisible()
  await page.mouse.move(100, 420, { steps: 5 })
  await page.screenshot({ path: screenshotPath('sidebar-peek.png') })
  await page.mouse.move(900, 420, { steps: 5 })
  await expect(sidebar).toBeHidden()
  // Peeking never changed the saved choice.
  expect(await page.evaluate(() => localStorage.getItem('unios-sidebar-hidden'))).toBe('1')
  await page.mouse.move(2, 420, { steps: 5 })
  await sidebar.getByRole('button', { name: 'Seitenleiste anheften' }).click()
  await page.mouse.move(900, 420, { steps: 5 })
  await expect(sidebar).toBeVisible()
  await expect(sidebar).not.toHaveAttribute('data-peek')
})

test('Rechtsklick auf eine Aufgabe: Link kopieren, Papierkorb mit Rückgängig', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const id = await createTask(page, 'Kontextmenü prüfen')
  await page.goto('/deadlines#tasks')
  const row = page.locator('.task-row', { hasText: 'Kontextmenü prüfen' })
  await row.click({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Aktionen für Kontextmenü prüfen' })
  await expect(menu.getByRole('menuitem')).toHaveText([
    'In neuem UniOS-Tab öffnen',
    'Link kopieren',
    'In den Papierkorb',
  ])
  await menu.getByRole('menuitem', { name: 'Link kopieren' }).click()
  await expect(page.getByText('Link kopiert.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`/tasks/${id}`)
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'In den Papierkorb' }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Rückgängig' }).click()
  await expect(row).toBeVisible()
})

test('Aufgabenseite: bearbeiten, Eigenschaften ändern, verknüpfen und wiederfinden', async ({ page }) => {
  const id = await createTask(page, 'Seite prüfen')
  await page.goto('/deadlines#tasks')
  await page.locator('.task-row', { hasText: 'Seite prüfen' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'In neuem UniOS-Tab öffnen' }).click()
  await expect(page).toHaveURL(new RegExp(`/tasks/${id}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'Seite prüfen' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Notizen' }).fill('Zwei Schritte offen.')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible()
  const rail = page.getByRole('complementary', { name: 'Details' })
  await rail.getByLabel('Status').selectOption('doing')
  await rail.getByLabel('Kurs').selectOption({ label: 'Programmieren 1' })
  await expect(rail.getByRole('link', { name: /Programmieren 1/ })).toBeVisible()
  const links = rail.getByRole('region', { name: 'Verknüpfungen' })
  await links.getByRole('button', { name: 'Verknüpfen' }).click()
  await links.getByRole('textbox', { name: 'Kurs, Material oder Eintrag suchen' }).fill('04_Schleifen')
  await links.getByRole('listitem').filter({ hasText: '04_Schleifen' }).first().getByRole('button').click()
  await expect(links.getByRole('link', { name: /04_Schleifen/ })).toBeVisible()
  await page.screenshot({ path: screenshotPath('task-page.png'), fullPage: true })
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Notizen' })).toHaveValue('Zwei Schritte offen.')
  await expect(rail.getByLabel('Status')).toHaveValue('doing')
  await rail.getByRole('button', { name: 'Details einklappen' }).click()
  await expect(rail.getByLabel('Status')).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Details einblenden' }).click()
  await expect(rail.getByLabel('Status')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await noOverflow(page)).toBe(true)
  await page.screenshot({ path: screenshotPath('task-page-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: '„Seite prüfen“ in den Papierkorb legen' }).click()
  await page.getByRole('button', { name: 'Rückgängig' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Seite prüfen' })).toBeVisible()
})

test('Die Datumskarte nennt fällige Aufgaben und öffnet die Liste', async ({ page }) => {
  await createTask(page, 'Heute erledigen')
  await page.goto('/notes')
  const card = page.locator('.sidebar-day')
  await card.hover()
  await expect(card).toContainText('1 Aufgabe fällig')
  await card.click()
  await expect(page).toHaveURL(/\/deadlines#tasks$/)
  await expect(page.locator('.task-row', { hasText: 'Heute erledigen' })).toBeVisible()
})

test('„Was ist neu“ erscheint nach einem Update genau einmal', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // A fresh installation only records the version.
  await expect(page.getByRole('dialog', { name: 'Was ist neu' })).toHaveCount(0)
  const version = await page.evaluate(() => localStorage.getItem('unios-release-seen-v1'))
  expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  await page.evaluate(() => localStorage.setItem('unios-release-seen-v1', '0.1.30'))
  await page.reload()
  const dialog = page.getByRole('dialog', { name: 'Was ist neu' })
  await expect(dialog.getByText(`Version ${version}`)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Verstanden' })).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await noOverflow(page)).toBe(true)
  await page.screenshot({ path: screenshotPath('whats-new-mobile.png') })
  await dialog.getByRole('button', { name: 'Verstanden' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(dialog).toHaveCount(0)
})
