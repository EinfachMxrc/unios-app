// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearWorkspace } from '@/lib/workspaceState'
import type { StudyStats } from '@/studyTypes'
import { StudyPage } from './StudyPage'
import type { LearningFocusContext } from '@/lib/learningFocus'
import type { DeckSummaries, DeckSummary } from './study/deckModel'

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  online: vi.fn(),
  writable: vi.fn(),
  mode: 'integrated' as 'integrated' | 'external',
  decks: null as DeckSummaries | null,
  decksLoading: false,
  stats: null as StudyStats | null,
}))
vi.mock('@/api', () => ({
  useApi: mocks.api,
  request: vi.fn(),
  localDate: (value: string) => value,
  activeIntlLocale: () => 'de',
}))
vi.mock('@/components/Shell', () => ({
  Shell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <div>
      {actions}
      {children}
    </div>
  ),
}))
vi.mock('@/components/LearningTabs', () => ({ LearningTabs: () => null }))
vi.mock('@/hooks/host', () => ({ useWritableHost: mocks.writable }))
vi.mock('@/hostAvailability', () => ({ useHostOnline: mocks.online }))
vi.mock('@/lib/runtimeAccess', () => ({ useRuntimeVerified: () => false }))
vi.mock('@/studyQueue', () => ({ flushReviews: vi.fn(), pendingReviewCount: async () => 0 }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key)
  return { useT: () => ({ t }) }
})

const deck = (deck_id: number, name: string, fields: Partial<DeckSummary> = {}): DeckSummary => ({
  deck_id,
  name,
  cards: 1,
  scope_cards: 209,
  counts: { new: 201, learning: 4, review: 4 },
  reviewed_today: 0,
  next_due: null,
  filtered: false,
  course: null,
  exam: null,
  ...fields,
})

const page = (entry = '/study') => (
  <MemoryRouter initialEntries={[entry]}>
    <StudyPage />
  </MemoryRouter>
)
const startLink = () => screen.getByRole('link', { name: /deckStartLabel:.*Synthetic/ })

beforeEach(() => {
  clearWorkspace()
  vi.clearAllMocks()
  mocks.mode = 'integrated'
  mocks.writable.mockReturnValue(false)
  mocks.decksLoading = false
  mocks.decks = { generated_at: '2026-10-07T12:00:00Z', decks: [deck(42, 'Uni::Synthetic')] }
  mocks.stats = { retention: null, daily_reviews: [], decks: [] }
  mocks.online.mockReturnValue(true)
  mocks.api.mockImplementation((path: string) => ({
    data: path.endsWith('/status')
      ? { mode: mocks.mode, cards: 209, notes: 209, reviews: 0, due: 209 }
      : path.endsWith('/decks')
        ? mocks.decks
        : path.endsWith('/stats')
          ? mocks.stats
          : null,
    loading: path.endsWith('/decks') && mocks.decksLoading,
    error: null,
    reload: () => undefined,
    updatedAt: Date.parse('2026-10-07T12:00:00Z'),
  }))
})
afterEach(() => {
  cleanup()
  clearWorkspace()
})

it('shows native category counts beyond a 100-card window and the full parent scope inventory', () => {
  render(page())
  expect(screen.getByText('deckCardCount:{"count":209}')).toBeTruthy()
  expect(screen.getByRole('list', { name: 'countsSummary:{"new":201,"learning":4,"review":4}' })).toBeTruthy()
  expect(mocks.api.mock.calls.some((call) => call[0] === '/api/anki/study/due')).toBe(false)
  expect(startLink().getAttribute('href')).toBe('/study/session/Uni%3A%3ASynthetic')
  expect(screen.getByRole('link', { name: /deckOpen:/ }).getAttribute('href')).toBe('/study/deck/Uni%3A%3ASynthetic')
})

it('separates ready decks from finished ones and shows course and exam', () => {
  mocks.decks!.decks.push(
    deck(43, 'Finished', {
      counts: { new: 0, learning: 0, review: 0 },
      course: { id: 5, name: 'Course Five' },
      exam: { id: 9, title: 'Final exam', exam_at: '2099-01-01T08:00:00Z' },
    }),
  )
  render(page())
  const ready = screen.getByRole('region', { name: 'sectionReady' })
  const done = screen.getByRole('region', { name: 'sectionDone' })
  expect(within(ready).getByText('Synthetic')).toBeTruthy()
  expect(within(done).getByText('Finished')).toBeTruthy()
  expect(within(done).getByText('Course Five', { selector: '.course-chip span' })).toBeTruthy()
  expect(within(done).getByText('Final exam')).toBeTruthy()
  expect(within(done).queryByRole('link', { name: /deckStartLabel/ })).toBeNull()
})

it('filters the gallery by course and offers to clear an empty selection', () => {
  mocks.decks!.decks.push(deck(43, 'Other', { course: { id: 5, name: 'Course Five' } }))
  render(page('/study?course=77'))
  expect(screen.getByText('filterEmptyTitle')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'filterClear' }))
  expect(startLink()).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: 'filterCourse' }), { target: { value: '5' } })
  expect(screen.queryByRole('link', { name: /deckStartLabel:.*Synthetic/ })).toBeNull()
  expect(screen.getByRole('link', { name: /deckStartLabel:.*Other/ })).toBeTruthy()
})

it('shows only native decks projected for the accepted course and preserves its bounded return context', () => {
  const focus: LearningFocusContext = {
    kind: 'block',
    id: 12,
    label: 'Accepted block',
    status: 'accepted',
    course_id: 2,
    course_name: 'Course B',
    exam_id: 3,
    exam_title: 'Exam B',
    exam_at: null,
    exam_changed: null,
    topics: [{ id: 4, name: 'Topic B' }],
    missing_topic_ids: [],
    duration_minutes: 35,
    starts_at: '2026-10-07T12:00:00Z',
    ends_at: null,
    card_scope: {
      mode: 'integrated',
      decks: [{ deck_id: 42, name: 'Uni::Synthetic' }],
      scope: 'course_related_decks',
      uncertain: false,
    },
  }
  mocks.decks!.decks.push(deck(43, 'Unrelated A'))
  const normalRead = mocks.api.getMockImplementation()!
  mocks.api.mockImplementation((path: string) =>
    path === '/api/learning/focus/block/12'
      ? { data: focus, error: null, loading: false, reload: () => undefined }
      : normalRead(path),
  )
  render(page('/study?focus=block%3A12'))
  expect(screen.queryByText('Unrelated A')).toBeNull()
  expect(startLink().getAttribute('href')).toBe('/study/session/Uni%3A%3ASynthetic?focus=block%3A12')
  expect(screen.queryByRole('link', { name: /deckOpen:/ })).toBeNull()
  expect(screen.getByRole('link', { name: /focusBackToWork/ }).getAttribute('href')).toBe('/learning/focus/block/12')
  expect(screen.queryByRole('button', { name: 'openCardBrowser' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'newDeck' })).toBeNull()
  expect(screen.queryByText('statsTitle')).toBeNull()
})

it('never falls back to global decks for an invalid focus reference', () => {
  render(page('/study?focus=block:0'))
  expect(screen.queryByRole('link', { name: /deckStartLabel/ })).toBeNull()
  expect(screen.getAllByText('focusContextUnavailable').length).toBeGreaterThan(0)
})

it('shows the timestamp of cached deck metadata and identifies its offline limits', () => {
  mocks.online.mockReturnValue(false)
  render(page())
  const notice = screen.getByText(/deckOverviewOfflineText/)
  expect(notice.textContent).toContain('deckSnapshotText:{"date":"2026-10-07T12:00:00.000Z"}')
})

it('does not describe deck metadata still loading as an empty collection', () => {
  mocks.decks = null
  mocks.decksLoading = true
  render(page())
  expect(screen.getByRole('status', { name: 'loading' })).toBeTruthy()
  expect(screen.queryByText('noDecksTitle')).toBeNull()
})

it('keeps decks before management in reading and focus order while external setup stays first', () => {
  mocks.writable.mockReturnValue(true)
  const view = render(page())
  const start = startLink()
  const transfer = screen.getByRole('button', { name: 'transferApproved' })
  const focusOrder = Array.from(view.container.querySelectorAll('a[href], button:not([disabled]), summary'))
  expect(focusOrder.indexOf(start)).toBeLessThan(focusOrder.indexOf(transfer))
  expect(screen.getByRole('button', { name: 'newDeck' }).hasAttribute('disabled')).toBe(false)

  mocks.mode = 'external'
  view.rerender(page())
  expect(screen.queryByRole('link', { name: /deckStartLabel/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'newDeck' })).toBeNull()
  expect(screen.getByRole('button', { name: 'startWithoutExisting' }).hasAttribute('disabled')).toBe(false)
})

it('exposes daily review values inside a named statistics group', () => {
  mocks.stats!.daily_reviews = [
    { day: '2026-10-07', count: 3 },
    { day: '2026-10-08', count: 0 },
  ]
  render(page())
  const group = screen.getByRole('group', { name: 'dailyReviewsAria' })
  expect(within(group).getByText('10-07')).toBeTruthy()
  expect(within(group).getByText('3')).toBeTruthy()
  expect(within(group).getByText('10-08')).toBeTruthy()
  expect(within(group).getByText('0')).toBeTruthy()
})
