// SPDX-License-Identifier: AGPL-3.0-or-later

import { screenshotPath } from './artifacts'

import { expect, test } from './fixtures'

const horizontalOverflow = () => document.documentElement.scrollWidth - innerWidth

test('a file and a link are added, assigned, pinned and found on the pinned page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/drop')
  const bar = page.getByRole('form', { name: 'Link oder Datei hinzufügen' })

  await page.getByTestId('file-input').setInputFiles({
    name: 'Kachel Probe.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Ein erfundener Satz über Kacheln.'),
  })
  await expect(page.getByText('1 Datei hinzugefügt. Ordne sie jetzt einem Kurs zu.')).toBeVisible()
  const tile = page.locator('.file-tile[data-file="Kachel Probe.txt"]')
  await expect(tile.locator('.file-badge')).toHaveText('TXT')

  // A file dragged onto the page lands in the same folder.
  const dropped = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['gezogen'], 'Gezogen Probe.md', { type: 'text/markdown' }))
    return transfer
  })
  await page.locator('.content').dispatchEvent('dragenter', { dataTransfer: dropped })
  await expect(page.getByText('Zum Hinzufügen loslassen')).toBeVisible()
  await page.locator('.content').dispatchEvent('drop', { dataTransfer: dropped })
  await expect(page.locator('.file-tile[data-file="Gezogen Probe.md"]')).toBeVisible()

  await bar.getByRole('textbox').fill('example.invalid/kachel-link')
  await bar.getByRole('button', { name: 'Link speichern' }).click()
  const link = page.locator('.file-tile[data-file="example.invalid – kachel-link"]')
  await expect(link).toBeVisible()

  await tile.getByRole('button', { name: 'Zuordnen: Kachel Probe.txt' }).click()
  const dialog = page.getByRole('dialog', { name: 'Zu einem Kurs hinzufügen' })
  await dialog.getByRole('combobox', { name: 'Kurs' }).selectOption({ label: 'Programmieren 1' })
  await dialog.getByRole('button', { name: 'Zuordnen' }).click()
  await expect(page.getByRole('status').getByRole('link', { name: 'Kachel Probe.txt' })).toBeVisible()

  await tile.hover()
  await tile.getByRole('button', { name: '„Kachel Probe.txt“ anpinnen' }).click()
  await expect(tile.getByRole('button', { name: '„Kachel Probe.txt“ lösen' })).toBeVisible()
  await link.hover()
  await link.getByRole('button', { name: '„example.invalid – kachel-link“ anpinnen' }).click()
  await expect(link.getByRole('button', { name: '„example.invalid – kachel-link“ lösen' })).toBeVisible()
  await page.screenshot({ path: screenshotPath('../.tmp/files-tiles-desktop.png') })

  // The list shows the same entries and the choice survives a reload.
  await page.getByRole('button', { name: 'Liste' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Kachel Probe.txt' })).toContainText('Programmieren 1')
  await page.reload()
  await expect(page.getByRole('table')).toBeVisible()
  await page.getByRole('button', { name: 'Kacheln' }).click()

  await page.goto('/pinned')
  const course = page.getByRole('region', { name: 'Programmieren 1' })
  await expect(course.getByRole('link', { name: 'Kachel Probe.txt' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ohne Kurs' })).toContainText('kachel-link')
  await course.getByRole('link', { name: 'Kachel Probe.txt' }).click()
  await expect(page.locator('.react-pdf__Page__textContent')).toContainText('Ein erfundener Satz über Kacheln.')

  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/drop', '/pinned', '/university-documents', '/trash', '/more']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.loading-layout')).toHaveCount(0)
    expect(await page.evaluate(horizontalOverflow), path).toBeLessThanOrEqual(0)
  }
  await page.goto('/pinned')
  await expect(course.getByRole('link', { name: 'Kachel Probe.txt' })).toBeVisible()
  await page.screenshot({ path: screenshotPath('../.tmp/pinned-mobile.png') })
  await page.getByRole('button', { name: '„Kachel Probe.txt“ lösen' }).click()
  await page.getByRole('button', { name: '„example.invalid – kachel-link“ lösen' }).click()
  await expect(page.getByRole('link', { name: 'Kachel Probe.txt' })).toHaveCount(0)
})

test('a course and a note are pinned from their own pages', async ({ page }) => {
  await page.goto('/courses/1')
  const header = page.locator('.course-header-actions')
  await header.getByRole('button', { name: 'Anpinnen', exact: true }).click()
  await expect(header.getByRole('button', { name: 'Lösen', exact: true })).toBeVisible()

  const created = await page.request.post('/api/notes', {
    data: { course_id: 1, resource_id: null, title: 'Angeheftete Probe', body: 'Erfunden.' },
  })
  expect(created.ok()).toBeTruthy()
  const { note } = await created.json()
  await page.goto(`/notes?id=${note.id}`)
  const toolbar = page.locator('.note-canvas-toolbar')
  await toolbar.getByRole('button', { name: 'Anpinnen', exact: true }).click()
  await expect(toolbar.getByRole('button', { name: 'Lösen', exact: true })).toBeVisible()

  await page.goto('/more')
  await page.getByRole('link', { name: 'Angepinnt', exact: true }).first().click()
  await expect(page).toHaveURL(/\/pinned$/)
  const course = page.getByRole('region', { name: 'Programmieren 1' })
  await expect(course.getByRole('link', { name: 'Angeheftete Probe' })).toBeVisible()
  await expect(course.getByRole('link', { name: 'Programmieren 1', exact: true })).toBeVisible()

  // A deleted note leaves the page and comes back when it is restored.
  await page.request.post(`/api/notes/${note.id}/trash`)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Angeheftete Probe' })).toHaveCount(0)
  await page.request.post(`/api/trash/note/${note.id}/restore`)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Angeheftete Probe' })).toBeVisible()

  await page.getByRole('button', { name: '„Angeheftete Probe“ lösen' }).click()
  await page.getByRole('button', { name: '„Programmieren 1“ lösen' }).click()
  await expect(page.getByRole('link', { name: 'Angeheftete Probe' })).toHaveCount(0)
  await page.request.post(`/api/notes/${note.id}/trash`)
  await page.request.delete(`/api/trash/note/${note.id}`)
})
