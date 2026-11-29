// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const DAY = 86_400_000
/** A calendar day relative to today in the campus time zone, as a date input expects it. */
const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + offset * DAY))

const fitsViewport = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function topicForCourse(page: Page) {
  const detail = await (await page.request.get('/api/courses/1')).json()
  const resource = detail.resources.find((item: { name: string }) => item.name === '04_Schleifen.pdf')
  const exercise = {
    question: 'Prüfungsfrage?',
    topic: 'Prüfungs-Thema',
    difficulty: 'easy',
    sample_solution: 'Antwort.',
    solution_steps: 'Schritt.',
    source_page: 1,
  }
  const created = await page.request.post('/api/ai/exercises/import', {
    data: {
      schema_version: 1,
      generated_by: 'browser-test',
      generated_at: new Date().toISOString(),
      source: { resource_id: resource.id, version: detail.versions[resource.id][0].version },
      exercises: [exercise],
    },
  })
  const [item] = await created.json()
  const approved = await page.request.put(`/api/ai/exercises/${item.id}`, {
    data: { ...exercise, status: 'approved' },
  })
  expect(approved.ok()).toBe(true)
  // A learning topic exists from the first answered exercise on.
  const attempt = await page.request.post(`/api/learning/practice/${item.id}/attempt`, {
    data: { answer: 'falsch', correct: false, error_kind: 'concept', duration_seconds: 5 },
  })
  expect(attempt.ok()).toBe(true)
}

test('the timeline shows the next exam, keeps past ones above today and plans a study block', async ({ page }) => {
  await topicForCourse(page)
  for (const [title, offset] of [
    ['Erfundene Altklausur', -20],
    ['Erfundene Spätklausur', 45],
  ] as const) {
    const response = await page.request.post('/api/exams', {
      data: { id: crypto.randomUUID(), title, exam_at: `${day(offset)}T09:00:00+01:00` },
    })
    expect(response.status()).toBe(201)
  }
  await page.goto('/exams')
  await expect(page.getByRole('heading', { name: 'Prüfungen', level: 1 })).toBeVisible()
  await expect(page.getByRole('article', { name: 'Erfundene Spätklausur' })).toContainText('Als Nächstes')

  // "C" opens the form.
  await page.locator('body').press('c')
  const dialog = page.getByRole('dialog', { name: 'Neue Prüfung' })
  await dialog.getByLabel('Titel').fill('Erfundene Klausur')
  await dialog.getByLabel('Datum').fill(day(12))
  await dialog.getByLabel('Uhrzeit').fill('10:30')
  await dialog.getByLabel('Kurs').selectOption('1')
  await dialog.getByLabel('Raum').fill('Erfundener Raum 2')
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect(dialog).toHaveCount(0)

  const next = page.getByRole('article', { name: 'Erfundene Klausur' })
  await expect(next).toContainText('Als Nächstes')
  await expect(next.locator('.exam-countdown')).toContainText('12 Tage bis zur Prüfung')
  await expect(next).toContainText('10:30')
  await expect(next.locator('.course-chip')).toBeVisible()
  await expect(page.getByRole('article', { name: 'Erfundene Spätklausur' })).not.toContainText('Als Nächstes')
  const order = await page
    .locator('.exam-timeline > li')
    .evaluateAll((items) => items.map((item) => item.querySelector('h3')?.textContent ?? item.className))
  expect(order).toEqual(['Erfundene Altklausur', 'exam-today', 'Erfundene Klausur', 'Erfundene Spätklausur'])

  const status = next.getByRole('group', { name: 'Status von Erfundene Klausur' })
  await status.getByRole('button', { name: 'Lernen' }).click()
  await expect(status.getByRole('button', { name: 'Lernen' })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(status.getByRole('button', { name: 'Lernen' })).toHaveAttribute('aria-pressed', 'true')

  await next.getByRole('button', { name: 'Vorbereitung für Erfundene Klausur' }).click()
  await next.getByLabel('Thema').selectOption({ label: 'Prüfungs-Thema' })
  await next.getByLabel('Beginn').fill(`${day(3)}T17:00`)
  await next.getByRole('button', { name: 'Lernblock planen' }).click()
  await expect(next.getByRole('link', { name: 'Lernblock Prüfungs-Thema starten' })).toBeVisible()
  expect(await (await page.request.get('/calendar.ics')).text()).toContain('Lernblock: Prüfungs-Thema')
  await next.getByRole('button', { name: 'Lernblock Prüfungs-Thema entfernen' }).click()
  await expect(next.getByText('Noch kein Lernblock geplant.')).toBeVisible()

  // A finished exam hands "up next" to the following one.
  await status.getByRole('button', { name: 'Erledigt' }).click()
  await expect(page.getByRole('article', { name: 'Erfundene Spätklausur' })).toContainText('Als Nächstes')

  // Archiving keeps the exam recoverable.
  await next.getByRole('button', { name: 'Erfundene Klausur bearbeiten' }).click()
  await page.getByRole('dialog', { name: 'Prüfung bearbeiten' }).getByRole('button', { name: 'Archivieren' }).click()
  await expect(next).toHaveCount(0)
  await page.getByRole('button', { name: 'Archiv anzeigen' }).click()
  await page.getByRole('button', { name: 'Erfundene Klausur wiederherstellen' }).click()
  await expect(next).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await fitsViewport(page)).toBe(true)
})

test('module parts carry weights, take an exam and edit grades in place', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('marc-ui-preferences-v1', JSON.stringify({ modules: { grades: true } })),
  )
  const exam = await page.request.post('/api/exams', {
    data: {
      id: crypto.randomUUID(),
      title: 'Erfundene Teilklausur',
      exam_at: `${day(30)}T09:00:00+01:00`,
      course_id: 1,
    },
  })
  expect(exam.status()).toBe(201)
  const created = await page.request.post('/api/grades', {
    data: { title: 'Erfundenes Gewichtungsmodul', ects: '5', status: 'open', course_id: 1 },
  })
  expect(created.status()).toBe(201)
  await page.goto('/grades')
  const card = page.locator('.grade-card').filter({ hasText: 'Erfundenes Gewichtungsmodul' })
  // Bands without a running semester open their first one; open the module's band if needed.
  if (!(await card.isVisible())) await page.locator('.semester-band').filter({ has: card }).locator('summary').click()

  await card.getByRole('button', { name: 'Teilleistung zu Erfundenes Gewichtungsmodul hinzufügen' }).click()
  await card.getByLabel('Aus Prüfung übernehmen (optional)').selectOption({ label: 'Erfundene Teilklausur' })
  await card.getByLabel('Gewicht %').fill('70')
  await card.getByRole('button', { name: 'Hinzufügen', exact: true }).click()
  await expect(card.getByRole('textbox', { name: 'Gewicht in Prozent für Erfundene Teilklausur' })).toHaveValue('70')
  await card.getByLabel('Teilleistung', { exact: true }).fill('Erfundenes Projekt')
  await card.getByLabel('Ergebnis', { exact: true }).fill('1,0')
  await card.getByRole('button', { name: 'Hinzufügen', exact: true }).click()
  await card.getByRole('button', { name: 'Fertig' }).click()
  await expect(card.locator('.grade-result')).toContainText('1.00')
  await expect(card.locator('.grade-result')).toContainText('Zwischenstand')

  const grade = card.getByRole('textbox', { name: 'Ergebnis für Erfundene Teilklausur' })
  await grade.fill('2,0')
  await grade.press('Enter')
  await expect(card.locator('.grade-result')).toContainText('1.70')
  await expect(card.getByText('100 % benotet')).toBeVisible()
  await page.reload()
  await expect(grade).toHaveValue('2')

  await card.getByRole('button', { name: 'Erfundenes Projekt entfernen' }).click()
  await expect(card.locator('.grade-result')).toContainText('2.00')
  await card.getByRole('button', { name: 'Rückgängig' }).click()
  await expect(card.locator('.grade-result')).toContainText('1.70')

  // The linked exam shows the result and leads back to the module's part.
  await card.getByRole('link', { name: /\d{2}\.\d{2}\.\d{4}/ }).click()
  await expect(page.getByRole('article', { name: 'Erfundene Teilklausur' })).toContainText('Note 2.00')

  await page.goto('/grades')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await fitsViewport(page)).toBe(true)
})
