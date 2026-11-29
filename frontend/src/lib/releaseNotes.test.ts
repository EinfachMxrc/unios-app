// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { beforeEach, expect, it } from 'vitest'
import changelog from 'virtual:unios-changelog'
import { acknowledgeNews, compareVersions, parseChangelog, pendingNews, SEEN_RELEASE_KEY } from './releaseNotes'

beforeEach(() => localStorage.clear())

it('reads released sections newest first and skips unreleased notes', () => {
  const releases = parseChangelog(
    [
      '# Änderungen',
      '## Unveröffentlicht',
      '- Noch nicht draußen',
      '## 0.1.9 – Klein (01.01.2026)',
      '- Neu: A',
      '',
      '## 0.1.10 – Groß (02.01.2026)',
      '- Neu: B',
      '  weiter eingerückt',
      '- Behoben: C',
    ].join('\r\n'),
  )
  expect(releases.map((item) => item.version)).toEqual(['0.1.10', '0.1.9'])
  expect(releases[0].title).toBe('Groß (02.01.2026)')
  expect(releases[0].items).toEqual(['Neu: B', 'Behoben: C'])
})

it('understands the real changelog', () => {
  const releases = parseChangelog(changelog)
  expect(releases[0].version).toBe(__UNIOS_RELEASE__)
  expect(releases[0].items.length).toBeGreaterThan(0)
})

it('compares versions by number', () => {
  expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0)
  expect(compareVersions('0.2.0', '0.1.32')).toBeGreaterThan(0)
  expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
})

it('records the version silently on a fresh installation', () => {
  expect(pendingNews('0.1.33')).toBeNull()
  expect(localStorage.getItem(SEEN_RELEASE_KEY)).toBe('0.1.33')
})

it('reports an update once, until it is acknowledged', () => {
  localStorage.setItem(SEEN_RELEASE_KEY, '0.1.32')
  expect(pendingNews('0.1.33')).toEqual({ since: '0.1.32' })
  expect(pendingNews('0.1.33')).toEqual({ since: '0.1.32' })
  acknowledgeNews('0.1.33')
  expect(pendingNews('0.1.33')).toBeNull()
})

it('shows the newest notes to someone who used UniOS before the version was remembered', () => {
  localStorage.setItem('unios.materials.seen-through', '12')
  expect(pendingNews('0.1.33')).toEqual({ since: null })
})

it('stays quiet after a downgrade and without a known version', () => {
  localStorage.setItem(SEEN_RELEASE_KEY, '0.2.0')
  expect(pendingNews('0.1.33')).toBeNull()
  expect(pendingNews('')).toBeNull()
})
