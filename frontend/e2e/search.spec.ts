// SPDX-License-Identifier: AGPL-3.0-or-later

import { screenshotPath } from './artifacts'

import { expect, test } from './fixtures'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

test('full-text search finds the right PDF page and respects the course chip', async ({ page }) => {
  await page.goto('/search')
  const field = page.getByRole('textbox', { name: 'Suchbegriff' })
  await field.fill('Rekursionstiefe')
  await expect(page).toHaveURL(/q=Rekursionstiefe/)
  await expect(field).toBeFocused()

  const result = page.locator('.search-result').filter({ hasText: '04_Schleifen.pdf' })
  await expect(result).toHaveCount(1)
  await expect(result).toContainText('Seite 2')
  await expect(result).toContainText('Rekursionstiefe')
  const markdownLink = result.getByRole('link', { name: /Markdown öffnen/ })
  const markdownPath = await markdownLink.getAttribute('href')
  expect(markdownPath).toBeTruthy()
  const markdown = await page.request.get(markdownPath!)
  expect(markdown.ok()).toBeTruthy()
  expect(await markdown.text()).toContain('## Seite 2')

  await field.pressSequentially(' in:Mathematik ')
  await expect(page.getByRole('button', { name: 'Filter entfernen: Kurs: Mathematik' })).toBeVisible()
  await expect(page.getByText('Keine Treffer', { exact: true })).toBeVisible()
  await field.fill('')
  await field.press('Backspace')
  await field.fill('Rekursionstiefe')
  await expect(result).toHaveCount(1)

  const output = path.resolve(import.meta.dirname, '../test-results/screenshots/phase2')
  await mkdir(output, { recursive: true })
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => localStorage.setItem('unios-theme', value), theme)
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 850 })
      await page.reload()
      await expect(result).toContainText('Seite 2')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await page.screenshot({
        path: screenshotPath(path.join(output, `search-results-${theme}-${width}.png`)),
        fullPage: true,
      })
    }
  }
})

test('the results page finds a question and course text and narrows by type tab', async ({ page }) => {
  await page.goto('/courses/1')
  const href = await page
    .locator('.resource-row')
    .filter({ hasText: '04_Schleifen.pdf' })
    .getByRole('link', { name: 'PDF öffnen' })
    .getAttribute('href')
  const versionId = Number(href?.split('/').pop())
  expect(versionId).toBeGreaterThan(0)
  const mark = await page.request.post(`/api/material/${versionId}/annotations`, {
    data: {
      kind: 'question',
      quote: 'Schleifen und Python Beispiele',
      page: 1,
      comment: 'Nuancenfrage zur Schleife',
    },
  })
  expect(mark.ok()).toBeTruthy()
  const material = await (await page.request.get('/api/courses/1/material')).json()
  const saved = await page.request.put('/api/courses/1/material/scratchpad', {
    data: {
      expected_revision: material.scratchpad_revision,
      body: 'Sprechstundenfrage Mittwoch',
    },
  })
  expect(saved.ok()).toBeTruthy()

  await page.goto('/search?q=Nuancenfrage')
  const result = page.locator('.search-result[data-kind="annotation"]')
  await expect(result).toContainText('04_Schleifen.pdf')
  await expect(result).toContainText('Markierung · Seite 1')
  const field = page.getByRole('textbox', { name: 'Suchbegriff' })
  await field.focus()
  await field.press('Tab')
  await expect(page.getByRole('tab', { selected: true })).toContainText('Notizen')
  await expect(result).toHaveCount(0)
  await field.press('Tab')
  await expect(page).toHaveURL(/tab=material/)
  await expect(result).toHaveCount(1)

  await field.fill('Sprechstundenfrage')
  await page.getByRole('tab', { name: /Notizen/ }).click()
  const courseNote = page.locator('.search-result[data-kind="course_note"]')
  await expect(courseNote).toContainText('Programmieren 1')
  await expect(courseNote).toContainText('Sprechstundenfrage')
})

test('the keyboard walks from the field through the results and opens one in a new tab', async ({ page }) => {
  await page.goto('/search?q=Schleifen')
  const field = page.getByRole('textbox', { name: 'Suchbegriff' })
  const links = page.locator('.search-hit-link')
  await expect(links.first()).toBeVisible()
  await field.focus()
  await field.press('ArrowDown')
  await expect(links.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(links.nth(1)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(field).toBeFocused()
  // Escape leaves the field, so Tab moves on again instead of switching the type.
  await field.press('Escape')
  await expect(field).not.toBeFocused()

  await field.focus()
  await field.press('ArrowDown')
  const target = await links.first().getAttribute('href')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.workspace-tabs-rail [data-workspace-tab]')).toHaveCount(2)
  expect(new URL(page.url()).pathname).toBe(new URL(target!, page.url()).pathname)
})
