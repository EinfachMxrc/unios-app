// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearWorkspace } from '@/lib/workspaceState'
import { syntheticStudyCard } from '@/studyTestFixtures'
import type { StudyCard } from '@/studyTypes'
import type { DeckSummary } from './study/deckModel'
import { DeckPage } from './DeckPage'

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  request: vi.fn(),
  writable: vi.fn(),
  cards: [] as StudyCard[],
  deck: null as DeckSummary | null,
}))
vi.mock('@/api', () => ({
  ApiError: class extends Error {
    status = 0
  },
  useApi: mocks.api,
  request: mocks.request,
  activeIntlLocale: () => 'de',
}))
vi.mock('@/components/Shell', () => ({ Shell: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/LearningTabs', () => ({ LearningTabs: () => null }))
vi.mock('@/hooks/host', () => ({ useWritableHost: mocks.writable }))
vi.mock('@/studyQueries', () => ({ invalidateStudyReads: vi.fn() }))
vi.mock('@/offlineCache', () => ({ queryClient: { invalidateQueries: vi.fn() } }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key)
  return { useT: () => ({ t }) }
})

function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}
const open = (entry = '/study/deck/Uni%3A%3AA') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/study/deck/:deck" element={<DeckPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Location />
    </MemoryRouter>,
  )
const field = (name: 'frontLabel' | 'backLabel') => screen.getByRole('textbox', { name }) as HTMLTextAreaElement
const type = (name: 'frontLabel' | 'backLabel', value: string) => fireEvent.change(field(name), { target: { value } })
const press = (name: 'frontLabel' | 'backLabel', init: KeyboardEventInit) => fireEvent.keyDown(field(name), init)
const sentCards = () => mocks.request.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body))

beforeEach(() => {
  clearWorkspace()
  vi.clearAllMocks()
  mocks.writable.mockReturnValue(true)
  mocks.cards = [syntheticStudyCard(1, 'Uni::A')]
  mocks.deck = {
    deck_id: 42,
    name: 'Uni::A',
    cards: 1,
    scope_cards: 1,
    counts: { new: 1, learning: 0, review: 0 },
    reviewed_today: 0,
    next_due: null,
    filtered: false,
    course: null,
    exam: null,
  }
  mocks.request.mockResolvedValue({})
  mocks.api.mockImplementation((path: string) => ({
    data: path.endsWith('/status')
      ? { mode: 'integrated' }
      : path.endsWith('/decks')
        ? { decks: [mocks.deck], generated_at: '2026-10-07T12:00:00Z' }
        : { cards: mocks.cards },
    loading: false,
    error: null,
    reload: () => undefined,
  }))
})
afterEach(() => {
  cleanup()
  clearWorkspace()
})

it('shows the deck numbers, its cards and both ways forward', () => {
  open()
  expect(screen.getByRole('link', { name: /deckStart:\{"count":1\}/ }).getAttribute('href')).toBe(
    '/study/session/Uni%3A%3AA',
  )
  expect(screen.getByRole('button', { name: /writeCards/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /cardEditLabel:.*Question 1/ })).toBeTruthy()
  expect(mocks.api).toHaveBeenCalledWith('/api/anki/study/cards?q=deck%3A%22Uni%3A%3AA%22')
})

it('starts writing with C and studying with L', () => {
  open()
  fireEvent.keyDown(window, { key: 'c' })
  expect(screen.getByRole('heading', { name: 'writerNew' })).toBeTruthy()
  // Typing in the writer never triggers the page shortcuts.
  press('frontLabel', { key: 'l' })
  expect(screen.getByTestId('location').textContent).toBe('/study/deck/Uni%3A%3AA?write=1')
  press('frontLabel', { key: 'Escape' })
  fireEvent.keyDown(window, { key: 'l' })
  expect(screen.getByTestId('location').textContent).toBe('/study/session/Uni%3A%3AA')
})

it('writes front, turns with Tab, adds with Ctrl+Enter and offers a blank card', async () => {
  open('/study/deck/Uni%3A%3AA?write=1')
  type('frontLabel', 'Question')
  press('frontLabel', { key: 'Tab' })
  type('backLabel', 'Answer')
  await act(async () => {
    press('backLabel', { key: 'Enter', ctrlKey: true })
  })
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith('/api/anki/study/decks/42/cards', expect.anything())
  expect(sentCards()[0]).toMatchObject({ front: 'Question', back: 'Answer' })
  expect(field('frontLabel').value).toBe('')
  expect(screen.getByText('writerAdded:{"count":1}')).toBeTruthy()
})

it('turns to the missing side instead of sending half a card', async () => {
  open('/study/deck/Uni%3A%3AA?write=1')
  type('frontLabel', 'Question')
  await act(async () => {
    press('frontLabel', { key: 'Enter', metaKey: true })
  })
  expect(field('backLabel')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe('writerMissingBack')
  expect(mocks.request).not.toHaveBeenCalled()
})

it('keeps the text and the same key after a lost answer, so a retry cannot duplicate', async () => {
  mocks.request.mockRejectedValueOnce(new Error('offline'))
  open('/study/deck/Uni%3A%3AA?write=1')
  type('frontLabel', 'Question')
  press('frontLabel', { key: 'Tab' })
  type('backLabel', 'Answer')
  await act(async () => {
    press('backLabel', { key: 'Enter', ctrlKey: true })
  })
  expect(screen.getByRole('alert').textContent).toBe('writerFailed')
  expect(field('backLabel').value).toBe('Answer')
  await act(async () => {
    press('backLabel', { key: 'Enter', ctrlKey: true })
  })
  const [first, second] = sentCards()
  expect(second).toEqual(first)
})

it('lets Shift+Tab leave the front so the writer never traps focus', () => {
  open('/study/deck/Uni%3A%3AA?write=1')
  expect(press('frontLabel', { key: 'Tab', shiftKey: true })).toBe(true)
  press('frontLabel', { key: 'Tab' })
  expect(press('backLabel', { key: 'Tab' })).toBe(true)
  expect(press('backLabel', { key: 'Tab', shiftKey: true })).toBe(false)
  expect(field('frontLabel')).toBeTruthy()
})

it('changes an existing card as literal text', async () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: /cardEditLabel/ }))
  type('frontLabel', 'Changed')
  await act(async () => {
    press('frontLabel', { key: 'Enter', ctrlKey: true })
  })
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith('/api/anki/study/cards/1', {
    method: 'PUT',
    body: JSON.stringify({ front: 'Changed', back: 'Answer 1', plain: true }),
  })
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('turns formatted cards over instead of editing away their markup', () => {
  mocks.cards = [{ ...syntheticStudyCard(1, 'Uni::A'), editable: null }]
  open()
  const card = screen.getByRole('button', { name: /cardTurnLabel/ })
  fireEvent.click(card)
  expect(card.textContent).toContain('Answer 1')
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('offers no writing on a read-only host', () => {
  mocks.writable.mockReturnValue(false)
  open()
  expect(screen.getByRole('button', { name: /writeCards/ }).hasAttribute('disabled')).toBe(true)
  fireEvent.keyDown(window, { key: 'c' })
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('explains a deck that no longer exists', () => {
  open('/study/deck/Gone')
  expect(screen.getByText('deckMissingTitle')).toBeTruthy()
})
