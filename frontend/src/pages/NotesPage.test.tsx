// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queryClient } from '@/offlineCache'
import type { NotesResponse } from '@/types'
import { NotesPage } from './NotesPage'
import { nextSort } from './notes/NotesOverview'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>()
  const { useQuery } = await import('@tanstack/react-query')
  return {
    ...actual,
    useApi: (path: string, options?: { enabled?: boolean }) => {
      const query = useQuery({
        queryKey: ['api', path],
        queryFn: () => mocks.request(path),
        enabled: options?.enabled ?? true,
      })
      return {
        data: query.data ?? null,
        error: query.error?.message ?? null,
        loading: query.isPending,
        updatedAt: 0,
        reload: () => {},
      }
    },
  }
})
vi.mock('@/offlineCache', async () => {
  const { QueryClient } = await import('@tanstack/react-query')
  return {
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    mayCache: () => false,
  }
})
vi.mock('@/hooks/host', () => ({ useWritableHost: () => true }))
vi.mock('@/hooks/useDebouncedValue', () => ({ useDebouncedValue: (value: string) => value }))
vi.mock('@/addons/AddonWidgetSlot', () => ({ AddonWidgetSlot: () => null }))
vi.mock('@/components/UliBuddy', () => ({ UliBuddy: () => null }))
vi.mock('@/components/Shell', () => ({
  Shell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}))
vi.mock('./notes/NoteDocument', () => ({
  NoteDocument: ({ id }: { id: string }) => <article data-testid="document">{id}</article>,
}))
vi.mock('./notes/NewNote', () => ({
  NewNote: ({ focusTitle }: { focusTitle?: boolean }) => (
    <article data-testid="new-note">{focusTitle ? 'title first' : 'unfocused'}</article>
  ),
}))

const noteId = 'bbbbbbbb-0000-0000-0000-000000000002'
const note = {
  id: noteId,
  code: 'NOT-4',
  course_id: 3,
  course_name: 'Lineare Algebra',
  resource_id: null,
  title: 'Eigenwerte',
  preview: 'Das charakteristische Polynom zuerst.',
  current_revision: 1,
  created_at: '2026-01-01T00:00:00',
  updated_at: '2026-01-02T00:00:00',
}
const list = (notes: NotesResponse['notes']): NotesResponse => ({
  notes,
  courses: [
    {
      id: 3,
      source: 'fixture',
      source_id: '1',
      name: 'Lineare Algebra',
      short_name: '',
      semester_id: null,
      is_active: true,
      download_other_groups: false,
    },
  ],
  page: { total: notes.length, offset: 0, limit: 50, has_more: false },
})
function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}
function open(route = '/notes') {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <NotesPage />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
const location = () => screen.getByTestId('location').textContent
beforeEach(() => {
  queryClient.clear()
  localStorage.clear()
  sessionStorage.clear()
  window.dispatchEvent(new Event('unios:workspace-cleared'))
  vi.clearAllMocks()
  mocks.request.mockImplementation((path: string) =>
    Promise.resolve(path.startsWith('/api/entries/') ? { code: 'NOT-4', kind: 'note', id: noteId } : list([note])),
  )
})
afterEach(() => {
  cleanup()
  queryClient.clear()
})

it('offers the newest pages to carry on and lists every note with preview, course and code', async () => {
  open()
  const table = await screen.findByRole('table')
  const row = within(table).getByRole('link', { name: 'Eigenwerte' }).closest('tr')!
  expect(row.textContent).toContain('NOT-4')
  expect(row.textContent).toContain('Das charakteristische Polynom zuerst.')
  expect(row.textContent).toContain('Lineare Algebra')
  expect(screen.getByRole('heading', { name: 'Weiterschreiben' })).toBeTruthy()
  expect(mocks.request.mock.calls.map((call) => call[0])).toContain('/api/notes?limit=3')
  fireEvent.click(row.querySelector('.notes-col-preview')!)
  await screen.findByTestId('document')
  expect(location()).toBe(`/notes?id=${noteId}`)
  expect(screen.getByRole('link', { name: 'Alle Notizen' }).getAttribute('href')).toBe('/notes')
})

it('sorts through the column heads and reports the order to assistive technology', async () => {
  open()
  const title = await screen.findByRole('button', { name: 'Titel' })
  const head = () => title.closest('th')!.getAttribute('aria-sort')
  expect(head()).toBe('none')
  fireEvent.click(title)
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('/api/notes?sort=title&order=asc'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Titel' }).closest('th')!.ariaSort).toBe('ascending'))
  fireEvent.click(screen.getByRole('button', { name: 'Titel' }))
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('/api/notes?sort=title&order=desc'))
})

it('starts every new column in its natural direction', () => {
  expect(nextSort({ key: 'updated', order: 'desc' }, 'updated')).toEqual({ key: 'updated', order: 'asc' })
  expect(nextSort({ key: 'updated', order: 'asc' }, 'course')).toEqual({ key: 'course', order: 'asc' })
  expect(nextSort({ key: 'title', order: 'asc' }, 'updated')).toEqual({ key: 'updated', order: 'desc' })
})

it('filters by text and course, hides the cards while searching and can reset', async () => {
  mocks.request.mockImplementation((path: string) => Promise.resolve(list(path.includes('q=') ? [] : [note])))
  open()
  await screen.findByRole('table')
  fireEvent.change(screen.getByRole('searchbox', { name: 'Notizen nach Titel suchen' }), {
    target: { value: 'nichts' },
  })
  await screen.findByText('Keine Notiz passt zu diesem Filter.')
  expect(screen.queryByRole('heading', { name: 'Weiterschreiben' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }))
  await screen.findByRole('table')
  fireEvent.change(screen.getByRole('combobox', { name: 'Notizen nach Kurs filtern' }), { target: { value: '3' } })
  await waitFor(() => expect(location()).toBe('/notes?course_id=3'))
})

it('opens a new note with the cursor meant for its title', async () => {
  open()
  await screen.findByRole('table')
  fireEvent.click(screen.getByRole('button', { name: 'Neue Notiz' }))
  expect((await screen.findByTestId('new-note')).textContent).toBe('title first')
  expect(location()).toBe('/notes?new=1')
})

it('follows a link that names a note by its code', async () => {
  open('/notes?id=not-4')
  expect((await screen.findByTestId('document')).textContent).toBe(noteId)
  expect(location()).toBe(`/notes?id=${noteId}`)
  expect(mocks.request).toHaveBeenCalledWith('/api/entries/NOT-4')
})

it('greets an empty notebook with one clear first step', async () => {
  mocks.request.mockResolvedValue(list([]))
  open()
  await screen.findByRole('heading', { name: 'Noch keine Notizen' })
  expect(screen.queryByRole('table')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Erste Notiz schreiben' }))
  await screen.findByTestId('new-note')
})

it('returns to the start when a later page has lost its last note', async () => {
  mocks.request.mockImplementation((path: string) => {
    if (!path.includes('offset=50'))
      return Promise.resolve({ ...list([note]), page: { total: 51, offset: 0, limit: 50, has_more: true } })
    return Promise.resolve({ ...list([]), page: { total: 50, offset: 50, limit: 50, has_more: false } })
  })
  open()
  await screen.findByRole('table')
  fireEvent.click(screen.getByRole('button', { name: 'Weiter' }))
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith(expect.stringContaining('offset=50')))
  await screen.findByRole('table')
  expect(screen.queryByRole('heading', { name: 'Noch keine Notizen' })).toBeNull()
})
