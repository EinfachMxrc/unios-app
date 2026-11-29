// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CommandPalette } from './CommandPalette'
import { hitFixture, rankedFixture } from './search/search.testFixtures'
import type { RankedSearch } from './search/searchModel'
import de from '@/i18n/locales/de/commandPalette'
import en from '@/i18n/locales/en/commandPalette'

const api = vi.hoisted(() => ({
  request: vi.fn(),
  navigate: vi.fn(),
  openTab: vi.fn(() => true),
  language: 'de' as 'de' | 'en',
  searchEnabled: true,
}))
vi.mock('@/api', () => ({
  request: api.request,
  activeIntlLocale: () => 'de-DE',
  dateFromApi: (value: string) => new Date(value),
  useApi: (path: string) => ({
    data:
      path === '/api/courses' ? { courses: [{ id: 4, name: 'Mathematik', short_name: null }], semesters: [] } : null,
  }),
}))
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: () => ({ data: undefined }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => api.navigate,
  Link: ({ children }: { children: unknown }) => children,
}))
vi.mock('@/hooks/useWorkspaceTabNavigation', () => ({
  useWorkspaceTabNavigation: () => ({ open: api.openTab }),
}))
vi.mock('@/preferences', () => ({
  getLanguage: () => 'de',
  usePreferences: () => ({ modules: { search: api.searchEnabled, courses: false, deadlines: true } }),
}))
vi.mock('@/hostAvailability', () => ({ useHostOnline: () => true }))
vi.mock('@/hooks/host', async () => ({ HostContext: (await import('react')).createContext(null) }))
vi.mock('@/lib/workspaceState', async () => {
  const { useState } = await import('react')
  return {
    useWorkspaceState: function useWorkspaceState(_key: string, initial: unknown) {
      return useState(initial)
    },
  }
})
vi.mock('@/lib/recentObjects', () => ({ useRecentObjects: () => [], clearRecentObjects: vi.fn() }))
vi.mock('@/components/sidebarCatalog', async () => {
  const { House } = await import('lucide-react')
  return {
    sidebarCatalog: () => [{ id: 'deadlines', to: '/deadlines', label: 'Termine', icon: House }],
    areaForPath: () => null,
  }
})
vi.mock('@/hooks/useMoodleRefresh', () => ({
  useMoodleRefresh: () => ({ busy: false, result: null, refresh: vi.fn() }),
}))
vi.mock('@/components/JotCapture', () => ({ JotCapture: () => <textarea aria-label="capture" /> }))
vi.mock('@/components/RegistryActions', () => ({ RegistryActions: () => null }))
vi.mock('@/i18n/useT', async () => {
  const namespaces = {
    de: {
      commandPalette: (await import('@/i18n/locales/de/commandPalette')).default,
      search: (await import('@/i18n/locales/de/search')).default,
      shortcuts: (await import('@/i18n/locales/de/shortcuts')).default,
    },
    en: {
      commandPalette: (await import('@/i18n/locales/en/commandPalette')).default,
      search: (await import('@/i18n/locales/en/search')).default,
      shortcuts: (await import('@/i18n/locales/en/shortcuts')).default,
    },
  }
  return {
    useT: (namespace: string) => ({
      t: (key: string, values: Record<string, unknown> = {}) => {
        const strings = (namespaces[api.language] as Record<string, Record<string, unknown>>)[namespace]
        return String(strings?.[key] ?? key).replace(/{{(\w+)}}/g, (_match, name: string) => String(values[name] ?? ''))
      },
    }),
  }
})

const requested = () =>
  api.request.mock.calls.map(([path]) => path as string).filter((path) => path.startsWith('/api/search/ranked?'))
const options = () => screen.queryAllByRole('option')
const titles = () => options().map((option) => option.querySelector('strong')?.textContent)
const chosen = () => options().find((option) => option.getAttribute('aria-selected') === 'true')
const wait = (milliseconds: number) => act(async () => void vi.advanceTimersByTime(milliseconds))

const answer = () =>
  rankedFixture([
    hitFixture('note', 'Rekursion Mitschrift'),
    hitFixture('document', 'Rekursion Folien', { href: '/material/3?page=2' }),
    hitFixture('announcement', 'Forum Rekursion', { href: 'https://example.org/forum/1', external: true }),
  ])

async function press(key: string, extra: Record<string, unknown> = {}) {
  fireEvent.keyDown(window, { key, ctrlKey: true, ...extra })
  await wait(0)
}

async function openSearch(label = 'Suchen') {
  render(<CommandPalette />)
  await press('k')
  return screen.getByRole('combobox', { name: label })
}

async function type(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } })
  await wait(120)
}

describe('command palette', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    api.request.mockReset()
    api.navigate.mockReset()
    api.openTab.mockClear()
    api.language = 'de'
    api.searchEnabled = true
    api.request.mockImplementation((path: string) =>
      Promise.resolve(path === '/api/system' ? { moodle_configured: false } : answer()),
    )
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each(
    (['de', 'en'] as const).flatMap((language) =>
      ['Win32', 'MacIntel'].flatMap((platform) =>
        [true, false].map((searchEnabled) => ({ language, platform, searchEnabled })),
      ),
    ),
  )(
    'includes visible localized label and shortcut in the accessible name ($language, $platform, search=$searchEnabled)',
    async ({ language, platform, searchEnabled }) => {
      api.language = language
      api.searchEnabled = searchEnabled
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
      const strings = language === 'de' ? de : en
      const label = searchEnabled ? strings.triggerText : strings.navigationText
      const shortcut = platform === 'MacIntel' ? '⌘ K' : language === 'de' ? 'Strg K' : 'Ctrl K'
      render(<CommandPalette />)
      const trigger = screen.getByRole('button', { name: `${label} ${shortcut} ${strings.openButtonLabel}` })
      expect(trigger.hasAttribute('aria-label')).toBe(false)
      expect(trigger.querySelector('span')?.textContent).toBe(label)
      expect(trigger.querySelector('kbd')?.textContent).toBe(shortcut)
      expect(trigger.querySelector('.sr-only')?.textContent).toBe(strings.openButtonLabel)
      // The mobile icon retains its name when the visible desktop text is hidden.
      trigger.querySelector<HTMLElement>('span:not(.sr-only)')!.style.display = 'none'
      trigger.querySelector('kbd')!.style.display = 'none'
      expect(screen.getByRole('button', { name: strings.openButtonLabel })).toBe(trigger)
      fireEvent.click(trigger)
      await wait(0)
      expect(screen.getByRole('dialog', { name: strings.title })).toBeTruthy()
    },
  )

  it('shows one ranked list, keeps the field focused and opens the chosen hit', async () => {
    const input = await openSearch()
    fireEvent.change(input, { target: { value: 'rekursion' } })
    await wait(119)
    expect(requested()).toHaveLength(0)
    await wait(1)
    expect(requested()).toHaveLength(1)
    expect(titles()).toEqual([
      'Rekursion Mitschrift',
      'Rekursion Folien',
      'Forum Rekursion',
      'Alle Treffer auf eigener Seite',
    ])
    expect(chosen()).toBe(options()[0])
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[0].id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(chosen()).toBe(options()[1])
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(api.navigate).toHaveBeenCalledWith('/material/3?page=2')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens in a new tab with Ctrl+Enter and a foreign page outside', async () => {
    const outside = vi.spyOn(window, 'open').mockReturnValue(null)
    let input = await openSearch()
    await type(input, 'rekursion')
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })
    expect(api.openTab).toHaveBeenCalledWith('/notes?id=Rekursion Mitschrift')
    expect(api.navigate).not.toHaveBeenCalled()
    await press('k')
    input = screen.getByRole('combobox', { name: 'Suchen' })
    await type(input, 'rekursion')
    fireEvent.click(screen.getByRole('option', { name: /Forum Rekursion/ }))
    expect(outside).toHaveBeenCalledWith('https://example.org/forum/1', '_blank', 'noopener,noreferrer')
  })

  it('stays open and says so when no further tab fits', async () => {
    api.openTab.mockReturnValueOnce(false)
    const input = await openSearch()
    await type(input, 'rekursion')
    fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText(de.tooManyTabs)).toBeTruthy()
  })

  it('walks through the type tabs with Tab and Shift+Tab', async () => {
    const input = await openSearch()
    await type(input, 'rekursion')
    const selected = () => screen.getByRole('tab', { selected: true }).textContent
    expect(selected()).toBe('Alle3')
    fireEvent.keyDown(input, { key: 'Tab' })
    await wait(120)
    expect(selected()).toContain('Notizen')
    expect(requested().at(-1)).toContain('group=notes')
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })
    expect(selected()).toContain('Sonstiges')
  })

  it('turns in: and # into chips that Backspace removes again', async () => {
    const input = (await openSearch()) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'in:Math' } })
    await wait(0)
    fireEvent.keyDown(input, { key: 'Enter' })
    await wait(120)
    expect(screen.getByRole('button', { name: 'Filter entfernen: Kurs: Mathematik' })).toBeTruthy()
    expect(input.value).toBe('')
    await type(input, '#klausur ')
    expect(screen.getByRole('button', { name: 'Filter entfernen: #klausur' })).toBeTruthy()
    expect(requested().at(-1)).toContain('course_id=4&label=klausur')
    fireEvent.keyDown(input, { key: 'Backspace' })
    await wait(120)
    expect(screen.queryByRole('button', { name: 'Filter entfernen: #klausur' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filter entfernen: Kurs: Mathematik' })).toBeTruthy()
  })

  it('puts a named section above the hits and opens the full results with Shift+Enter', async () => {
    const input = await openSearch()
    await type(input, 'Termine')
    expect(titles()[0]).toBe('Termine')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(api.navigate).toHaveBeenCalledWith('/deadlines')
    await press('k')
    const again = screen.getByRole('combobox', { name: 'Suchen' })
    await type(again, 'alpha & beta')
    fireEvent.keyDown(again, { key: 'Enter', shiftKey: true })
    expect(api.navigate).toHaveBeenLastCalledWith('/search?q=alpha+%26+beta')
  })

  it('quick open asks for titles at once, and Ctrl+Shift+P lists commands only', async () => {
    render(<CommandPalette />)
    await press('p')
    const quick = screen.getByRole('combobox', { name: 'Titel suchen' })
    expect(screen.queryByRole('tablist')).toBeNull()
    fireEvent.change(quick, { target: { value: 'r' } })
    await wait(0)
    expect(requested().at(-1)).toContain('titles_only=true')
    await press('P', { shiftKey: true })
    const commands = screen.getByRole('combobox', { name: 'Befehl suchen' })
    fireEvent.change(commands, { target: { value: '' } })
    await wait(0)
    expect(titles()).toContain('Daten aktualisieren')
    expect(titles()).toContain('Termine')
    expect(options().find((option) => option.textContent?.includes('Daten aktualisieren'))).toHaveProperty(
      'ariaDisabled',
    )
    const before = requested().length
    await type(commands, 'neue notiz')
    expect(requested()).toHaveLength(before)
    fireEvent.keyDown(commands, { key: 'Enter' })
    expect(api.navigate).toHaveBeenCalledWith('/notes?new=1')
  })

  it('closes with the same shortcut and opens quick capture with Ctrl+Alt+N', async () => {
    await openSearch()
    await press('k')
    expect(screen.queryByRole('dialog')).toBeNull()
    await press('n', { altKey: true, code: 'KeyN' })
    expect(screen.getByRole('textbox', { name: 'capture' })).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('waits for the answer to what was typed before Enter opens it', async () => {
    const pending: ((value: RankedSearch) => void)[] = []
    api.request.mockImplementation((path: string) =>
      path === '/api/system'
        ? Promise.resolve({ moodle_configured: false })
        : new Promise<RankedSearch>((resolve) => pending.push(resolve)),
    )
    const input = await openSearch()
    await type(input, 'old')
    await type(input, 'new')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(api.navigate).not.toHaveBeenCalled()
    // A late answer to the earlier words is ignored.
    await act(async () => pending[0](rankedFixture([hitFixture('note', 'old-note')])))
    expect(screen.queryByText('old-note')).toBeNull()
    await act(async () => pending[1](rankedFixture([hitFixture('note', 'new-note')])))
    await wait(0)
    expect(api.navigate).toHaveBeenCalledWith('/notes?id=new-note')
  })

  it('only offers sections when the content search is switched off', async () => {
    api.searchEnabled = false
    const input = await openSearch()
    await type(input, 'Termine')
    expect(titles()).toEqual(['Termine'])
    expect(requested()).toHaveLength(0)
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})
