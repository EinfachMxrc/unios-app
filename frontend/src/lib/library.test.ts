// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest'
import { fileBadge, linkHost, linkTitle, webAddress } from './library'
import { relativeDuration } from './relativeTime'

vi.mock('@/api', () => ({ request: vi.fn() }))
vi.mock('@/offlineCache', () => ({ queryClient: { invalidateQueries: vi.fn() } }))

describe('web addresses', () => {
  it('accepts http and https and adds the scheme when it is missing', () => {
    expect(webAddress(' https://example.invalid/a b ')).toBeNull()
    expect(webAddress('https://example.invalid/blatt.pdf')).toBe('https://example.invalid/blatt.pdf')
    expect(webAddress('www.example.invalid/x')).toBe('https://www.example.invalid/x')
  })

  it('rejects other schemes, plain words and empty input', () => {
    expect(webAddress('javascript:alert(1)')).toBeNull()
    expect(webAddress('file:///c:/geheim.txt')).toBeNull()
    expect(webAddress('C:\\Users\\datei.txt')).toBeNull()
    expect(webAddress('Skript')).toBeNull()
    expect(webAddress('')).toBeNull()
  })

  it('names a link from its address alone', () => {
    expect(linkTitle('https://www.example.invalid/mathe/Formel%20Blatt.pdf')).toBe('example.invalid – Formel Blatt.pdf')
    expect(linkTitle('https://example.invalid/')).toBe('example.invalid')
    expect(linkTitle('https://example.invalid/%E0%A4%A')).toBe('example.invalid – %E0%A4%A')
    expect(linkHost('kein link')).toBe('kein link')
  })
})

describe('file badge', () => {
  it('shows the extension of the stored file, nothing for links or files without one', () => {
    expect(fileBadge({ type: 'file', name: 'Skript', filename: 'Skript.v2.pdf' })).toBe('PDF')
    expect(fileBadge({ type: 'file', name: 'Makefile', filename: null })).toBeNull()
    expect(fileBadge({ type: 'link', name: 'a.pdf', filename: null })).toBeNull()
  })
})

describe('relative time', () => {
  const now = new Date('2026-11-10T12:00:00Z')
  it.each([
    ['2026-11-10T11:59:40Z', 'jetzt'],
    ['2026-11-10T11:50:00Z', 'vor 10 Minuten'],
    ['2026-11-10T09:00:00Z', 'vor 3 Stunden'],
    ['2026-11-09T11:00:00Z', 'gestern'],
    ['2026-11-06T12:00:00Z', 'vor 4 Tagen'],
    ['2026-10-20T12:00:00Z', 'vor 3 Wochen'],
    ['2025-09-01T12:00:00Z', 'letztes Jahr'],
  ])('describes %s', (moment, text) => {
    expect(relativeDuration(new Date(moment), now, 'de-DE')).toBe(text)
  })
})
