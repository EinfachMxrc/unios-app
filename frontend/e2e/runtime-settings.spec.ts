// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from './fixtures'

test('host preferences save row by row without restart and remain readable on mobile', async ({ page }) => {
  await page.goto('/settings#connections')
  await page.locator('#connections').getByText('Erweitert', { exact: true }).click()
  const interval = page.getByLabel('Synchronisation alle Minuten', { exact: true })
  await expect(interval).toHaveValue('60')
  await interval.fill('30')
  await interval.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'aktiv' })).toBeVisible()
  await interval.fill('3')
  await interval.press('Enter')
  await expect(page.getByRole('alert')).toContainText('zwischen 5 und 1440')
  await interval.fill('30')
  await expect(page.getByRole('status').filter({ hasText: 'aktiv' })).toHaveCount(0)

  await page.goto('/settings#calendar')
  const warnings = page.getByLabel('Fristwarnung (Tage vorher)', { exact: true })
  await warnings.fill('7, 2')
  await warnings.blur()
  await expect(page.getByRole('status').filter({ hasText: 'aktiv' })).toBeVisible()

  await page.reload()
  await expect(page.getByLabel('Fristwarnung (Tage vorher)', { exact: true })).toHaveValue('7, 2')
  await page.goto('/settings#connections')
  await page.locator('#connections').getByText('Erweitert', { exact: true }).click()
  await expect(page.getByLabel('Synchronisation alle Minuten', { exact: true })).toHaveValue('30')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
