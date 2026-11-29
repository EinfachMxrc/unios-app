// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from './fixtures'

const labels = {
  general: 'Allgemein',
  appearance: 'Darstellung',
  calendar: 'Kalender',
  editor: 'Editor',
  learning: 'Lernen',
  connections: 'Verbindungen',
  backup: 'Sicherung',
  agent: 'KI/Agent',
  shortcuts: 'Tastenkürzel',
  about: 'Über',
}
type Section = keyof typeof labels

for (const width of [1440, 390]) {
  test(`settings sections are a flat list and keep drafts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('/settings#appearance')
    const navigation = page.getByRole('navigation', { name: 'Einstellungsbereiche' })
    const active = page.locator('.settings-content > .settings-section:not([hidden])')
    const select = async (section: Section) => {
      await navigation.getByRole('link', { name: labels[section], exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/settings#${section.replace('/', '\\/')}$`))
      await expect(active).toHaveCount(1)
      await expect(active).toHaveAttribute('id', section)
      await expect(active.getByRole('heading', { level: 2, name: labels[section], exact: true })).toBeVisible()
      await expect(navigation.getByRole('link', { name: labels[section], exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      )
      expect(await page.evaluate(() => document.documentElement.scrollWidth), section).toBeLessThanOrEqual(width)
    }

    await expect(navigation.getByRole('link')).toHaveText(Object.values(labels))
    await expect(active).toHaveAttribute('id', 'appearance')
    await expect(page.locator('#general')).toBeHidden()
    await page.getByRole('combobox', { name: 'Design', exact: true }).selectOption('dark')
    for (const section of Object.keys(labels) as Section[]) await select(section)

    await select('general')
    await expect(page.getByRole('combobox', { name: 'Sprache', exact: true })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Design', exact: true })).toHaveCount(0)
    await select('about')
    const message = 'Erfundener Entwurf bleibt beim Wechsel des Einstellungsbereichs erhalten.'
    await page.getByRole('textbox', { name: 'Deine Beschreibung', exact: true }).fill(message)
    await select('backup')
    const exportPanel = page
      .locator('#backup .glass-card')
      .filter({ has: page.getByRole('heading', { name: 'Daten exportieren', exact: true }) })
    await exportPanel.getByRole('checkbox').check()
    // Visited sections remain mounted, while their controls leave the visible interaction path.
    await expect(page.locator('#alpha-feedback')).toBeHidden()
    await expect(page.locator('#alpha-feedback')).toHaveValue(message)
    await select('about')
    await expect(page.getByRole('textbox', { name: 'Deine Beschreibung', exact: true })).toHaveValue(message)
    await select('backup')
    await expect(exportPanel.getByRole('checkbox')).toBeChecked()
    await select('appearance')
    await page.reload()
    await expect(page).toHaveURL(/\/settings#appearance$/)
    await expect(active).toHaveAttribute('id', 'appearance')
    await expect(page.getByRole('combobox', { name: 'Design', exact: true })).toHaveValue('dark')
    await expect(page.locator('#general')).toBeHidden()
  })
}

test('earlier section links and single-setting links still land on their setting', async ({ page }) => {
  const active = page.locator('.settings-content > .settings-section:not([hidden])')
  for (const [hash, section, target] of [
    ['reminders', 'calendar', 'Fristwarnung (Tage vorher)'],
    ['calendar.quietStart', 'calendar', 'Ruhezeit ab'],
  ]) {
    await page.goto(`/settings#${hash}`)
    await expect(active).toHaveAttribute('id', section)
    await expect(page.getByLabel(target, { exact: true })).toBeInViewport()
  }
  await page.goto('/settings#data')
  await expect(active).toHaveAttribute('id', 'backup')
  await page.goto('/settings#feedback')
  await expect(active).toHaveAttribute('id', 'about')
  await expect(page.getByRole('textbox', { name: 'Deine Beschreibung', exact: true })).toBeInViewport()
})

for (const width of [1440, 390]) {
  test(`search finds rows across sections and works their controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/settings')
    const search = page.getByRole('searchbox', { name: 'Einstellungen durchsuchen' })
    const content = page.locator('.settings-content')

    await search.fill('barrierefreiheit')
    await expect(content.getByRole('switch', { name: 'Hoher Kontrast', exact: true })).toBeVisible()
    await expect(content.getByRole('combobox', { name: 'Schriftgröße', exact: true })).toBeVisible()
    await expect(content.getByRole('combobox', { name: 'Design', exact: true })).toBeHidden()
    await expect(content.getByRole('combobox', { name: 'Sprache', exact: true })).toBeHidden()

    // One word, two sections: the language of reminders and of the backup.
    await search.fill('sicherung')
    await expect(content.getByRole('heading', { level: 2, name: 'Sicherung', exact: true })).toBeVisible()
    await expect(content.getByLabel('Sicherung alle Minuten', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await search.fill('ruhezeit')
    await content.getByRole('combobox', { name: 'Ruhezeit ab', exact: true }).selectOption('22')
    await expect(content.getByRole('status').filter({ hasText: 'Gespeichert und aktiv.' })).toBeVisible()
    await content.getByRole('combobox', { name: 'Ruhezeit ab', exact: true }).selectOption('')
    await expect(content.getByRole('combobox', { name: 'Ruhezeit bis', exact: true })).toBeDisabled()

    await search.fill('gibt es nicht')
    await expect(content.getByText('Keine Einstellung passt')).toBeVisible()
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await expect(content.getByRole('combobox', { name: 'Sprache', exact: true })).toBeVisible()

    await search.fill('design')
    await page
      .getByRole('navigation', { name: 'Einstellungsbereiche' })
      .getByRole('link', { name: 'Editor', exact: true })
      .click()
    await expect(search).toHaveValue('')
    await expect(content.getByRole('switch', { name: 'Rechtschreibprüfung', exact: true })).toBeVisible()
  })
}

test('the section list stays in reach on a long page and opens the next one at its heading', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/settings#shortcuts')
  await page.getByText('Kopieren, ausschneiden, einfügen, alles markieren').scrollIntoViewIfNeeded()
  const link = page
    .getByRole('navigation', { name: 'Einstellungsbereiche' })
    .getByRole('link', { name: 'Darstellung', exact: true })
  await expect(link).toBeInViewport()
  const bar = (await page.locator('.app-topbar').boundingBox())!
  const search = (await page.getByRole('searchbox', { name: 'Einstellungen durchsuchen' }).boundingBox())!
  expect(search.y).toBeGreaterThanOrEqual(bar.y + bar.height)
  await link.click()
  await expect(page.getByRole('heading', { level: 2, name: 'Darstellung', exact: true })).toBeInViewport()
})

test('a shortcut can be rebound, clashes are named and it works at once', async ({ page }) => {
  await page.goto('/settings#shortcuts')
  const section = page.locator('#shortcuts')
  const change = (action: string) => section.getByRole('button', { name: `Taste für „${action}“ ändern` })

  await change('Neue Notiz').click()
  await expect(change('Neue Notiz')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('j')
  await expect(section.getByRole('alert')).toContainText('gehört schon zu „Nächster Eintrag in der Liste“')
  await section.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(change('Neue Notiz')).toContainText('N')

  await change('Befehlspalette öffnen').click()
  await page.keyboard.press('Control+Shift+P')
  await expect(change('Befehlspalette öffnen')).toContainText('Strg Umschalt P')
  // While recording, the old key must not open anything.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Befehlspalette' })).toHaveCount(0)
  await page.keyboard.press('Control+Shift+P')
  await expect(page.getByRole('dialog', { name: 'Befehlspalette' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.reload()
  await expect(change('Befehlspalette öffnen')).toContainText('Strg Umschalt P')
  await section.getByRole('button', { name: '„Befehlspalette öffnen“ zurücksetzen' }).click()
  await expect(change('Befehlspalette öffnen')).toContainText('Strg K')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Befehlspalette' })).toBeVisible()
})

test('connections show their state at a glance and open their management in place', async ({ page }) => {
  await page.goto('/settings#connections')
  const section = page.locator('#connections')
  for (const name of ['Moodle', 'Hochschulportale', 'Uni-Mail', 'Kalender-Abo', 'Geräte', 'GitHub'])
    await expect(section.getByRole('article', { name, exact: true })).toBeVisible()
  const feed = section.getByRole('article', { name: 'Kalender-Abo', exact: true })
  await expect(section.getByText(/calendar\.ics\?token=/)).toHaveCount(0)
  await feed.getByRole('button', { name: 'Link anzeigen' }).click()
  await expect(section.getByText(/calendar\.ics\?token=/)).toBeVisible()
  await section.getByRole('article', { name: 'Geräte' }).getByRole('button', { name: 'Geräte verwalten' }).click()
  await expect(section.getByRole('button', { name: 'Gerät koppeln' })).toBeVisible()
  // System technology waits behind "Erweitert".
  await expect(section.getByRole('switch', { name: 'Abgabe über die App' })).toBeHidden()
  await section.getByText('Erweitert', { exact: true }).click()
  await expect(section.getByRole('switch', { name: 'Abgabe über die App' })).toBeVisible()
  await expect(section.getByRole('link', { name: 'System öffnen' })).toBeVisible()
})
