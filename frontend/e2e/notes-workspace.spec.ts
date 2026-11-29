// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from './fixtures'
import { noteEditor } from './noteEditor'

test('the note list sorts, finds an identifier and a new page starts in its title', async ({ page }) => {
  const create = async (title: string, body: string) => {
    const response = await page.request.post('/api/notes', { data: { course_id: 1, title, body } })
    expect(response.ok(), await response.text()).toBeTruthy()
    return (await response.json()).note as { id: string; code: string }
  }
  const first = await create('Zahlensysteme', 'Binär, oktal und hexadezimal.')
  await create('Abbruchbedingung', 'Jede Rekursion braucht einen Basisfall.')

  await page.goto('/notes')
  await expect(page.getByRole('heading', { name: 'Weiterschreiben' })).toBeVisible()
  const rows = page.locator('.note-list-item')
  await expect(rows.first()).toContainText('Abbruchbedingung')
  await expect(rows.first()).toContainText('Jede Rekursion braucht einen Basisfall.')
  await page.getByRole('button', { name: 'Titel', exact: true }).click()
  await page.getByRole('button', { name: 'Titel', exact: true }).click()
  await expect(rows.first()).toContainText('Zahlensysteme')
  await expect(page.getByRole('columnheader', { name: 'Titel' })).toHaveAttribute('aria-sort', 'descending')

  await page.getByRole('searchbox', { name: 'Notizen nach Titel suchen' }).fill(first.code.toLowerCase())
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Zahlensysteme')

  // The identifier works as a link and the page continues with the note's own address.
  await page.goto(`/notes?id=${first.code}`)
  await expect(page).toHaveURL(new RegExp(`[?&]id=${first.id}`))
  await expect(page.getByRole('heading', { name: 'Zahlensysteme' })).toBeVisible()
  await expect(page.getByRole('button', { name: `Kennung ${first.code} kopieren` })).toBeVisible()

  await page.getByRole('button', { name: 'Neue Notiz', exact: true }).click()
  const title = page.getByRole('textbox', { name: 'Notiztitel', exact: true })
  await expect(title).toBeFocused()
  await page.keyboard.type('Direkt losgeschrieben')
  await page.keyboard.press('Enter')
  await expect(noteEditor(page)).toBeFocused()
  await page.keyboard.type('Erster Satz.')
  await page.getByRole('button', { name: 'Notiz anlegen', exact: true }).click()
  await expect(page).toHaveURL(/[?&]id=[0-9a-f-]{36}/)
  await page.getByRole('link', { name: 'Alle Notizen' }).click()
  // The list remembers its filter; clearing it shows the new page again.
  await page.getByRole('searchbox', { name: 'Notizen nach Titel suchen' }).fill('')
  await expect(page.locator('.note-list-item').filter({ hasText: 'Direkt losgeschrieben' })).toContainText(
    'Erster Satz.',
  )
})

test('working in a quick note creates a note, moves it to its list and can be undone', async ({ page }) => {
  const capture = async (body: string, course_id: number | null) => {
    const id = crypto.randomUUID()
    const response = await page.request.post('/api/jots', {
      data: { id, kind: 'thought', body, course_id, created_at: new Date().toISOString() },
    })
    expect(response.ok(), await response.text()).toBeTruthy()
    return (await response.json()) as { id: string; code: string }
  }
  const jot = await capture('Schleifeninvariante erklären\nMit eigenem Beispiel.', 1)
  const loose = await capture('Gedanke ohne Kurs', null)

  await page.goto('/jots')
  const views = page.getByRole('group', { name: 'Voreinstellungen' })
  await expect(views.getByRole('button', { name: 'Offen 2' })).toHaveAttribute('aria-pressed', 'true')
  await page
    .locator(`#jot-${jot.id}`)
    .getByRole('button', { name: /^Einarbeiten/ })
    .click()
  const notice = page.getByRole('status').filter({ hasText: `${jot.code} ist eingearbeitet` })
  await expect(notice).toBeVisible()
  await expect(page.locator(`#jot-${jot.id}`)).toHaveCount(0)
  await expect(views.getByRole('button', { name: 'Offen 1' })).toBeVisible()

  await views.getByRole('button', { name: 'Eingearbeitet 1' }).click()
  const row = page.locator(`#jot-${jot.id}`)
  await expect(row).toContainText('Eingearbeitet in')
  await row.getByRole('link', { name: 'Schleifeninvariante erklären' }).click()
  await expect(page.getByRole('heading', { name: 'Schleifeninvariante erklären' })).toBeVisible()
  await expect(page.locator('.rendered-note')).toContainText('Mit eigenem Beispiel.')
  await page.locator('.rendered-note').getByRole('link', { name: 'Ursprüngliche Schnellnotiz' }).click()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: 'Wieder öffnen' }).click()
  await expect(row.getByRole('button', { name: /^Einarbeiten/ })).toBeVisible()
  // Working it in again finds the note made before instead of writing a twin.
  await row.getByRole('button', { name: /^Einarbeiten/ }).click()
  await expect(row).toContainText('Eingearbeitet in')
  const notes = await (await page.request.get('/api/notes?course_id=1&q=Schleifeninvariante')).json()
  expect(notes.page.total).toBe(1)

  await page.goto('/jots')
  const open = page.locator(`#jot-${loose.id}`)
  await open.getByRole('button', { name: /^Einarbeiten/ }).click()
  await open.getByRole('combobox', { name: /Kurs der neuen Notiz/ }).selectOption({ label: 'Programmieren 1' })
  await open.getByRole('button', { name: 'Notiz anlegen' }).click()
  await expect(page.getByRole('status').filter({ hasText: `${loose.code} ist eingearbeitet` })).toBeVisible()
  await expect(page.getByText('Nichts offen', { exact: true })).toBeVisible()
  await page.goto(`/jots#${loose.code}`)
  await expect(page.locator(`#jot-${loose.id}`)).toBeVisible()
})

test('both lists fit a phone in light and dark', async ({ page }, testInfo) => {
  await page.request.post('/api/notes', {
    data: { course_id: 1, title: 'Eine ausführliche Überschrift für schmale Anzeigen', body: 'Wort '.repeat(60) },
  })
  await page.request.post('/api/jots', {
    data: {
      id: crypto.randomUUID(),
      kind: 'question',
      body: 'Eine lange Frage ohne Leerzeichen: ' + 'x'.repeat(90),
      course_id: 1,
      created_at: new Date().toISOString(),
    },
  })
  await page.setViewportSize({ width: 390, height: 844 })
  for (const theme of ['light', 'dark']) {
    await page.goto('/notes')
    await page.evaluate((value) => localStorage.setItem('unios-theme', value), theme)
    for (const path of ['/notes', '/jots', '/jots?view=all']) {
      await page.goto(path)
      await expect(page.locator('.note-list-item, .jot-row').first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await page.screenshot({ path: testInfo.outputPath(`${theme}-${path.replace(/\W+/g, '-')}.png`), fullPage: true })
    }
  }
})
