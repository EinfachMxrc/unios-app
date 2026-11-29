// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from './fixtures'
import type { Page } from '@playwright/test'
import { hitFixture, rankedFixture } from '../src/components/search/search.testFixtures'

async function openPalette(page: Page, shortcut = 'Control+k', label = 'Suchen') {
  await page.goto('/courses')
  // goto can finish before the asynchronous app shell and its keyboard listener
  // mount. Wait for the rendered screen before sending the shortcut.
  await expect(page.getByRole('heading', { name: 'Kurse', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Befehlspalette öffnen' })).toBeVisible()
  await page.keyboard.press(shortcut)
  const dialog = page.getByRole('dialog', { name: 'Befehlspalette', exact: true })
  await expect(dialog).toBeVisible()
  const field = dialog.getByRole('combobox', { name: label, exact: true })
  await expect(field).toBeFocused()
  return { dialog, field }
}

async function createNote(page: Page, title: string, body: string) {
  const created = await page.request.post('/api/notes', { data: { course_id: 1, title, body } })
  expect(created.ok()).toBeTruthy()
  return (await created.json()).note.id as string
}

test('Ctrl+K ranks every kind in one list and opens the best hit with Enter', async ({ page }) => {
  const id = await createNote(page, 'Terminierung der Rekursion', 'Ein Basisfall beendet die Rekursion.')
  const { dialog, field } = await openPalette(page)
  await field.fill('Terminierung der Rekursion')
  const first = dialog.getByRole('option').first()
  await expect(first).toHaveAccessibleName(/^Terminierung der Rekursion\s*Notiz/)
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await field.press('ArrowDown')
  await expect(first).toHaveAttribute('aria-selected', 'false')
  await field.press('ArrowUp')
  await field.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/notes\\?id=${id}$`))
  await expect(page.locator('.rendered-note')).toContainText('Basisfall')
})

test('type tabs, filter chips and Backspace narrow the same list', async ({ page }, info) => {
  await createNote(page, 'Schleifen im Überblick', 'Zähler und Abbruchbedingung.')
  const { dialog, field } = await openPalette(page)
  await field.fill('Schleifen')
  await expect(dialog.getByRole('option', { name: /04_Schleifen\.pdf/ })).toBeVisible()
  await field.press('Tab')
  await expect(dialog.getByRole('tab', { selected: true })).toContainText('Notizen')
  await expect(dialog.getByRole('option', { name: /Schleifen im Überblick/ })).toBeVisible()
  await expect(dialog.getByRole('option', { name: /04_Schleifen\.pdf/ })).toHaveCount(0)
  await field.press('Tab')
  await expect(dialog.getByRole('tab', { selected: true })).toContainText('Unterlagen')
  await expect(dialog.getByRole('option', { name: /04_Schleifen\.pdf/ })).toBeVisible()
  await field.press('Shift+Tab')
  await field.press('Shift+Tab')
  await expect(dialog.getByRole('tab', { selected: true })).toContainText('Alle')
  await expect(field).toBeFocused()

  await field.fill('in:Mathe')
  await expect(dialog.getByRole('option', { name: 'Kurs: Mathematik' })).toBeVisible()
  await field.press('Enter')
  const course = dialog.getByRole('button', { name: 'Filter entfernen: Kurs: Mathematik' })
  await expect(course).toBeVisible()
  await field.pressSequentially('Schleifen')
  await expect(dialog.getByText('Keine Treffer', { exact: true })).toBeVisible()
  await field.fill('')
  await field.press('Backspace')
  await expect(course).toHaveCount(0)

  await field.pressSequentially('#unbekannt Schleifen')
  await expect(dialog.getByRole('button', { name: 'Filter entfernen: #unbekannt' })).toBeVisible()
  await expect(dialog.getByText('Keine Treffer', { exact: true })).toBeVisible()
  await field.fill('')
  await field.press('Backspace')
  await field.fill('Schleifen')
  await expect(dialog.getByRole('option', { name: /04_Schleifen\.pdf/ })).toBeVisible()
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      localStorage.setItem('unios-theme', value)
      dispatchEvent(new StorageEvent('storage', { key: 'unios-theme' }))
    }, theme)
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath(`palette-${theme}-${width}.png`), animations: 'disabled' })
    }
  }
})

test('Ctrl+Enter opens a hit in a new UniOS tab and Shift+Enter the results page', async ({ page }) => {
  const id = await createNote(page, 'Tabnotiz zur Rekursion', 'Wird in einem neuen Tab geöffnet.')
  const { field } = await openPalette(page)
  await field.fill('Tabnotiz')
  await expect(page.getByRole('option', { name: /Tabnotiz zur Rekursion/ })).toBeVisible()
  await field.press('Control+Enter')
  await expect(page).toHaveURL(new RegExp(`/notes\\?id=${id}$`))
  const tabs = page.locator('.workspace-tabs-rail [data-workspace-tab]')
  await expect(tabs).toHaveCount(2)
  await page.keyboard.press('Control+k')
  const again = page.getByRole('combobox', { name: 'Suchen', exact: true })
  await again.fill('Tabnotiz')
  await again.press('Shift+Enter')
  await expect(page).toHaveURL(/\/search\?q=Tabnotiz$/)
  await expect(page.locator('.search-result').filter({ hasText: 'Tabnotiz zur Rekursion' })).toBeVisible()
})

test('Ctrl+P jumps by title only and Ctrl+Shift+P runs commands', async ({ page }) => {
  await createNote(page, 'Kurzer Titel', 'Nur im Text steht das Wort Nadelöhr.')
  const { dialog, field } = await openPalette(page, 'Control+p', 'Titel suchen')
  await expect(dialog.getByRole('tablist')).toHaveCount(0)
  await field.fill('Nadelöhr')
  await expect(dialog.getByText('Keine Treffer', { exact: true })).toBeVisible()
  await field.fill('Kurzer')
  await expect(dialog.getByRole('option', { name: /Kurzer Titel/ })).toBeVisible()
  await page.keyboard.press('Control+Shift+P')
  const commands = dialog.getByRole('combobox', { name: 'Befehl suchen', exact: true })
  await expect(commands).toBeFocused()
  await commands.fill('')
  await expect(dialog.getByRole('group', { name: 'Anlegen' })).toBeVisible()
  await commands.fill('neue notiz')
  await expect(dialog.getByRole('option').first()).toHaveAccessibleName('Neue Notiz')
  await commands.press('Enter')
  await expect(page).toHaveURL(/\/notes\?new=1$/)
})

test('an own task found by search opens for editing', async ({ page }) => {
  const created = await page.request.post('/api/tasks', {
    data: { id: crypto.randomUUID(), title: 'Rekursionsblatt nachrechnen' },
  })
  expect(created.ok()).toBeTruthy()
  const { field } = await openPalette(page)
  await field.fill('Rekursionsblatt')
  await expect(page.getByRole('option', { name: /Rekursionsblatt nachrechnen\s*Aufgabe/ })).toBeVisible()
  await field.press('Enter')
  await expect(page).toHaveURL(/\/deadlines\?task=[0-9a-f-]+#tasks$/)
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('Rekursionsblatt nachrechnen')
})

test('late answers to earlier words stay hidden and a foreign page opens outside', async ({ page }) => {
  let releaseOld!: () => void
  let oldHandled!: () => void
  const oldGate = new Promise<void>((resolve) => {
    releaseOld = resolve
  })
  const oldDone = new Promise<void>((resolve) => {
    oldHandled = resolve
  })
  const opened: string[] = []
  await page.exposeFunction('recordPaletteWindowOpen', (url: string) => void opened.push(url))
  await page.addInitScript(() => {
    window.open = (url) => {
      void (window as unknown as { recordPaletteWindowOpen: (url: string) => void }).recordPaletteWindowOpen(
        String(url),
      )
      return null
    }
  })
  await page.route(
    (url) => url.pathname === '/api/search/ranked',
    async (route) => {
      const query = new URL(route.request().url()).searchParams.get('q') ?? ''
      if (query === 'old') await oldGate
      const forum = hitFixture('announcement', `${query}-forum`, {
        href: 'https://example.org/forum/0',
        external: true,
      })
      try {
        await route.fulfill({ json: rankedFixture([forum]) })
      } finally {
        if (query === 'old') oldHandled()
      }
    },
  )
  try {
    const { dialog, field } = await openPalette(page)
    const oldRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get('q') === 'old')
    await field.fill('old')
    await oldRequest
    await field.fill('latest')
    await expect(dialog.getByRole('option', { name: /latest-forum/ })).toBeVisible()
    releaseOld()
    await oldDone
    await expect(dialog.getByRole('option', { name: /old-forum/ })).toHaveCount(0)
    await dialog.getByRole('option', { name: /latest-forum/ }).click()
    await expect.poll(() => opened).toEqual(['https://example.org/forum/0'])
    await expect(page).toHaveURL(/\/courses$/)
  } finally {
    // Always release intercepted requests so the shared fixture can unroute cleanly.
    releaseOld()
  }
})
