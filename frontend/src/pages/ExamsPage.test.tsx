// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ExamsPage } from './ExamsPage'

const state = vi.hoisted(() => ({ exams: [] as unknown[], writable: true }))

vi.mock('@/api', () => ({
  activeIntlLocale: () => 'de-DE',
  localDate: (value: string) => value,
  request: vi.fn(),
  useApi: (path: string) => ({
    data: path.startsWith('/api/exams')
      ? { exams: state.exams, next_exam_id: 2, today: '2026-11-29' }
      : path.startsWith('/api/courses')
        ? { courses: [], semesters: [] }
        : undefined,
    error: null,
    loading: false,
    updatedAt: null,
    reload: vi.fn(),
  }),
}))
vi.mock('@/offlineCache', async () => {
  const { QueryClient } = await import('@tanstack/react-query')
  return { queryClient: new QueryClient() }
})
vi.mock('@/hooks/host', () => ({ useWritableHost: () => state.writable }))
vi.mock('@/components/LearningTabs', () => ({ LearningTabs: () => null }))
vi.mock('@/hooks/useApiMutation', () => ({
  extractApiErrorMessage: String,
  useApiMutation: () => ({ mutate: vi.fn(), pending: false, error: null }),
}))
vi.mock('@/preferences', () => ({ usePreferences: () => ({ modules: { courses: true, grades: true } }) }))
vi.mock('@/i18n/useT', () => ({
  useT: () => ({ t: (key: string, values?: { count?: number }) => (values?.count ? `${key} ${values.count}` : key) }),
}))
vi.mock('@/components/Shell', () => ({
  Shell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}))

const exam = (id: number, title: string, days: number | null) => ({
  id,
  title,
  days_until: days,
  exam_at: days === null ? null : `2026-12-${String(10 + id).padStart(2, '0')}T08:00:00Z`,
  course_id: null,
  course_name: null,
  location: null,
  status: 'upcoming',
  source: 'manual',
  revision: 1,
  archived_at: null,
  registration: null,
  decks: [],
  blocks: [],
  grade: null,
})

beforeEach(() => {
  state.writable = true
  state.exams = [exam(1, 'Vergangen', -4), exam(2, 'Naechste', 11), exam(3, 'Spaeter', 40), exam(4, 'Offen', null)]
})
afterEach(cleanup)

const open = () =>
  render(
    <MemoryRouter initialEntries={['/exams']}>
      <ExamsPage />
    </MemoryRouter>,
  )

test('places past exams above today and counts the days of the next one only', () => {
  open()

  const rows = [...screen.getByRole('list', { name: 'timelineLabel' }).children]
  expect(rows.map((row) => row.querySelector('h3')?.textContent ?? row.className)).toEqual([
    'Vergangen',
    'exam-today',
    'Naechste',
    'Spaeter',
  ])
  const next = screen.getByRole('article', { name: 'Naechste' })
  expect(next.textContent).toContain('nextUp')
  expect(next.querySelector('.exam-countdown strong')?.textContent).toBe('11')
  expect(screen.getByRole('article', { name: 'Spaeter' }).textContent).not.toContain('nextUp')
  expect(screen.getByRole('article', { name: 'Offen' })).toBeTruthy()
})

test('folds older past exams away until asked', () => {
  state.exams = [1, 2, 3, 4, 5].map((id) => exam(id, `Alt ${id}`, id - 10))
  open()

  expect(screen.queryByRole('article', { name: 'Alt 1' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'olderButton 2' }))
  expect(screen.getByRole('article', { name: 'Alt 1' })).toBeTruthy()
})

test('opens the form with C, but not on a read-only device', () => {
  open()
  fireEvent.keyDown(window, { key: 'c' })
  expect(screen.getByRole('dialog', { name: 'createTitle' })).toBeTruthy()
  cleanup()

  state.writable = false
  open()
  fireEvent.keyDown(window, { key: 'c' })
  expect(screen.queryByRole('dialog')).toBeNull()
})
