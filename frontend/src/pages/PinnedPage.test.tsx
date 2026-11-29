// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queryClient } from '@/offlineCache'
import type { PinItem } from '@/lib/pins'
import { PinnedPage } from './PinnedPage'

const mocks = vi.hoisted(() => ({ pins: [] as unknown[], request: vi.fn(), writable: true }))
vi.mock('@/api', () => ({
  request: mocks.request,
  useApi: () => ({ data: { pins: mocks.pins }, loading: false, error: null, updatedAt: 0, reload: vi.fn() }),
  localDate: (value: string) => value.slice(0, 10),
  dateFromApi: (value: string) => new Date(value),
  activeIntlLocale: () => 'de-DE',
}))
vi.mock('@/offlineCache', async () => {
  const { QueryClient } = await import('@tanstack/react-query')
  return { queryClient: new QueryClient(), mayCache: () => true }
})
vi.mock('@/hooks/host', () => ({ useWritableHost: () => mocks.writable }))
vi.mock('@/hooks/useCampusDay', () => ({ useCampusDay: () => ({ day: '2026-11-10' }) }))
vi.mock('@/components/Shell', () => ({ Shell: ({ children }: { children: ReactNode }) => <main>{children}</main> }))

const pin = (values: Partial<PinItem> & Pick<PinItem, 'kind' | 'id' | 'title'>): PinItem => ({
  course_id: null,
  course_name: null,
  url: '/notes',
  due_at: null,
  due_on: null,
  done: false,
  filename: null,
  pinned_at: '2026-11-09T10:00:00Z',
  ...values,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.writable = true
  mocks.pins = [
    pin({ kind: 'clip', id: 'c1', title: 'Formelsammlung', url: 'https://example.invalid/f' }),
    pin({ kind: 'note', id: 'n1', title: 'Eigenwerte', course_id: 2, course_name: 'Mathematik', url: '/notes?id=n1' }),
    pin({
      kind: 'task',
      id: 't1',
      title: 'Anmelden',
      course_id: 2,
      course_name: 'Mathematik',
      due_on: '2026-11-01',
      url: '/deadlines#tasks',
    }),
    pin({ kind: 'course', id: '5', title: 'Algorithmen', course_id: 5, course_name: 'Algorithmen', url: '/courses/5' }),
  ]
})
afterEach(cleanup)

const open = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <PinnedPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

it('groups by course, entries without a course last, and by kind inside', () => {
  open()
  expect(screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent)).toEqual([
    'Algorithmen',
    'Mathematik',
    'Ohne Kurs',
  ])
  const maths = screen.getByRole('region', { name: 'Mathematik' })
  expect(
    within(maths)
      .getAllByRole('heading', { level: 3 })
      .map((item) => item.textContent?.trim()),
  ).toEqual(['Aufgaben1', 'Notizen1'])
  expect(within(maths).getByRole('link', { name: 'Eigenwerte' }).getAttribute('href')).toBe('/notes?id=n1')
  expect(within(maths).getByText('überfällig seit 2026-11-01')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Formelsammlung' }).getAttribute('target')).toBe('_blank')
})

it('filters to one kind and back', () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Notizen' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Alle' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(4)
})

it('unpins from the list', async () => {
  mocks.request.mockResolvedValue(undefined)
  open()
  fireEvent.click(screen.getByRole('button', { name: '„Eigenwerte“ lösen' }))
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('/api/pins/note/n1', { method: 'DELETE' }))
})

it('says why unpinning failed', async () => {
  mocks.request.mockRejectedValue(new Error('Gerät liest nur'))
  open()
  fireEvent.click(screen.getByRole('button', { name: '„Eigenwerte“ lösen' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Gerät liest nur')
})

it('cannot change pins on a reading device', () => {
  mocks.writable = false
  open()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '„Eigenwerte“ lösen' }).disabled).toBe(true)
})

it('explains how to pin when nothing is pinned', () => {
  mocks.pins = []
  open()
  expect(screen.getByText('Noch nichts angepinnt')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Zu den Kursen' }).getAttribute('href')).toBe('/courses')
})
