// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queryClient } from '@/offlineCache'
import messages from '@/i18n/locales/de/jots'
import { docFromApi, docText } from '@/editor/doc'
import type { Jot, JotsResponse, NoteDetail } from '@/types'
import { JotsPage } from './JotsPage'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  listFailure: false,
  pending: [] as Jot[],
  taskCourse: null as number | null,
}))
vi.mock('@/api', () => ({
  request: mocks.request,
  localDate: (date: string) => date,
  useApi: () => ({ data: null, error: null, loading: false }),
}))
vi.mock('@/lib/relativeTime', () => ({ relativeTime: (date: string) => date }))
vi.mock('@/offlineCache', async () => {
  const { QueryClient } = await import('@tanstack/react-query')
  return {
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
    mayCache: () => true,
  }
})
vi.mock('@/hooks/host', () => ({ useWritableHost: () => true }))
vi.mock('@/hooks/useJotOutbox', () => ({ useJotOutbox: () => ({ pending: mocks.pending }) }))
vi.mock('@/jotQueue', () => ({ flushJots: vi.fn() }))
vi.mock('@/components/JotCapture', () => ({ JotCapture: () => null }))
vi.mock('@/components/LinkedItems', () => ({ LinkedItems: () => null }))
vi.mock('@/components/PinButton', () => ({ PinButton: () => null }))
vi.mock('@/components/Shell', () => ({ Shell: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/i18n/useT', () => ({
  useT: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      (messages[key as keyof typeof messages] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
        String(values[name]),
      ),
  }),
}))

const noteId = 'bbbbbbbb-0000-0000-0000-000000000002'
function jot(index: number): Jot {
  return {
    id: `aaaaaaaa-0000-0000-0000-${String(index).padStart(12, '0')}`,
    kind: 'thought',
    body: `Synthetischer Eintrag ${index}`,
    course_id: 3,
    note_id: noteId,
    task_id: null,
    created_at: '',
    updated_at: '',
  }
}
const items = Array.from({ length: 205 }, (_, index) => jot(index + 1))
const docOf = (text: string) => ({
  version: 1,
  blocks: [{ id: 'para0001', type: 'paragraph', props: {}, content: [{ type: 'text', text }], children: [] }],
})
function detail(body = 'Vorhandener Text', document: unknown = docOf(body)): NoteDetail {
  return {
    note: {
      id: noteId,
      course_id: 3,
      course_name: 'Kurs',
      title: 'Mitschrift',
      current_revision: 7,
      created_at: '',
      updated_at: '',
      resource_id: null,
    },
    selected_revision: 7,
    body,
    document: document as NoteDetail['document'],
    versions: [],
  }
}
function response(
  path: string,
): JotsResponse & { page: { total: number; offset: number; limit: number; has_more: boolean } } {
  const params = new URL(path, 'http://localhost').searchParams
  const offset = Number(params.get('offset'))
  const target = params.get('jot_id')
  const selected = target ? items.filter((item) => item.id === target) : items
  return {
    jots: selected
      .slice(offset, offset + 20)
      .map((item) =>
        mocks.taskCourse && item.id === items[0].id ? { ...item, task_id: 55, task_course_id: mocks.taskCourse } : item,
      ),
    courses: [
      {
        id: 3,
        source: 'fixture',
        source_id: '1',
        name: 'Kurs',
        short_name: '',
        semester_id: null,
        is_active: true,
        download_other_groups: false,
      },
    ],
    notes: [detail().note],
    counts: { open: selected.length, incorporated: 2, week: 7, all: selected.length + 2 },
    page: { total: selected.length, offset, limit: 20, has_more: offset + 20 < selected.length },
  }
}
const createdId = 'cccccccc-0000-0000-0000-000000000009'
const patches = () => mocks.request.mock.calls.filter((call) => call[1]?.method === 'PATCH')
const statusCall = (id: string, note: string | null) => [
  `/api/jots/${id}/status`,
  expect.objectContaining({
    method: 'PATCH',
    body: JSON.stringify({ incorporated: note !== null, note_id: note }),
  }),
]
function Location() {
  const location = useLocation()
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search}
      {location.hash}
    </output>
  )
}
function open(route = '/jots') {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <JotsPage />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
async function expandFirst() {
  await screen.findByText('Synthetischer Eintrag 1')
  fireEvent.click(screen.getAllByRole('button', { name: 'Zuordnung und Mitschrift' })[0])
}
beforeEach(() => {
  queryClient.clear()
  localStorage.clear()
  vi.clearAllMocks()
  mocks.listFailure = false
  mocks.pending = []
  mocks.taskCourse = null
  Element.prototype.scrollIntoView = vi.fn()
  mocks.request.mockImplementation((path: string, options?: RequestInit) => {
    if (path.startsWith('/api/jots?'))
      return mocks.listFailure ? Promise.reject(new Error('Synthetic refetch error')) : Promise.resolve(response(path))
    if (path === '/api/host') return Promise.resolve({ mode: 'host', generation: 12 })
    if (path === '/api/notes' && options?.method === 'POST') {
      const sent = JSON.parse(options.body as string)
      const made = detail('', sent.document)
      return Promise.resolve({ ...made, note: { ...made.note, id: createdId, title: sent.title } })
    }
    if (path.startsWith('/api/notes?')) return Promise.resolve({ notes: [], courses: [] })
    if (path.startsWith('/api/notes/'))
      return Promise.resolve(
        options?.method === 'PUT' ? detail('', JSON.parse(options.body as string).document) : detail(),
      )
    return Promise.resolve(undefined)
  })
})
afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.restoreAllMocks()
})

it('renders 20 saved entries at a time and reaches entries older than 200 with real server pagination', async () => {
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  expect(document.querySelectorAll('.jot-row')).toHaveLength(20)
  expect(screen.getByText('Seite 1 von 11 · 205 Einträge')).toBeTruthy()
  for (let page = 1; page <= 10; page++) {
    fireEvent.click(screen.getByRole('button', { name: 'Ältere Einträge' }))
    await screen.findByText(`Synthetischer Eintrag ${page * 20 + 1}`)
  }
  expect(document.querySelectorAll('.jot-row')).toHaveLength(5)
  expect(screen.getByTestId('location').textContent).toBe('/jots?offset=200')
  expect((screen.getByRole('button', { name: 'Ältere Einträge' }) as HTMLButtonElement).disabled).toBe(true)
})

it.each([false, true])(
  'resolves and focuses an exact old UUID target, uppercase=%s, beyond the first 200',
  async (uppercase) => {
    open(`/jots#jot-${uppercase ? items[204].id.toUpperCase() : items[204].id}`)
    await screen.findByText('Synthetischer Eintrag 205')
    expect(document.querySelectorAll('.jot-row')).toHaveLength(1)
    expect(document.activeElement).toBe(document.getElementById(`jot-${items[204].id}`))
    expect(mocks.request.mock.calls[0][0]).toContain(`jot_id=${items[204].id}`)
    fireEvent.click(screen.getByRole('link', { name: 'Alle Schnellnotizen anzeigen' }))
    await screen.findByText('Synthetischer Eintrag 1')
    expect(document.querySelectorAll('.jot-row')).toHaveLength(20)
  },
)

it('assignment details are collapsed by default and metadata assignment does not copy note text', async () => {
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  await expandFirst()
  expect(screen.getByText(/Der Text der Mitschrift bleibt dabei unverändert/)).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox', { name: 'Notiz für Synthetischer Eintrag 1' }), {
    target: { value: '' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Zuordnen' }))
  await waitFor(() => expect(mocks.request.mock.calls.some((call) => call[1]?.method === 'PATCH')).toBe(true))
  expect(mocks.request.mock.calls.find((call) => call[1]?.method === 'PATCH')).toEqual([
    `/api/jots/${items[0].id}/assignment`,
    { method: 'PATCH', body: JSON.stringify({ course_id: 3, note_id: null }) },
  ])
  expect(mocks.request.mock.calls.some((call) => call[1]?.method === 'PUT')).toBe(false)
})

it('explicit copy appends note text with revision and lease guards while leaving the original jot visible', async () => {
  open()
  await expandFirst()
  fireEvent.click(screen.getByRole('button', { name: 'In Mitschrift übernehmen' }))
  await screen.findByText('Text in der Mitschrift ergänzt.')
  const write = mocks.request.mock.calls.find((call) => call[1]?.method === 'PUT')!
  expect(write[0]).toBe(`/api/notes/${noteId}`)
  expect(write[1].headers).toEqual({ 'X-UniOS-Lease-Generation': '12' })
  const sent = JSON.parse(write[1].body)
  expect(sent).toMatchObject({ title: 'Mitschrift', expected_revision: 7 })
  expect(docText(docFromApi(sent.document))).toBe(`Vorhandener Text\n${items[0].body}\nUrsprüngliche Schnellnotiz`)
  expect(JSON.stringify(sent.document)).toContain(`"href":"/jots#jot-${items[0].id}"`)
  expect(screen.getByText('Synthetischer Eintrag 1')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Mitschrift öffnen' }).getAttribute('href')).toBe(`/notes?id=${noteId}`)
  // Only the status changes; course and own note assignment are not rewritten.
  await waitFor(() => expect(patches()).toEqual([statusCall(items[0].id, noteId)]))
})

it('opens the existing smart-capture task in its real course after the jot was assigned elsewhere', async () => {
  mocks.taskCourse = 9
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  expect(screen.getByRole('link', { name: 'Aufgabe im Kurs öffnen' }).getAttribute('href')).toBe(
    '/courses/9#assignment-55',
  )
})

it('shows the open entries first and switches between the four lists with their counts', async () => {
  open('/jots?offset=40')
  await screen.findByText('Synthetischer Eintrag 41')
  expect(mocks.request.mock.calls[0][0]).toContain('preset=open')
  expect(screen.getByRole('button', { name: 'Offen 205' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'Diese Woche 7' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Alle 207' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Eingearbeitet 2' }))
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/jots?view=incorporated'))
  await waitFor(() =>
    expect(mocks.request.mock.calls.some((call) => call[0].includes('preset=incorporated'))).toBe(true),
  )
})

it('turns a quick note into a new note, marks it and offers to open it again', async () => {
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  fireEvent.click(screen.getByRole('button', { name: `Einarbeiten: ${items[0].body}` }))
  await screen.findByText(`Synthetischer Eintrag 1 ist eingearbeitet in „${items[0].body}“.`)
  const create = mocks.request.mock.calls.find((call) => call[1]?.method === 'POST')!
  expect(create[0]).toBe('/api/notes')
  expect(JSON.parse(create[1].body)).toMatchObject({ course_id: 3, title: items[0].body })
  expect(patches()).toEqual([statusCall(items[0].id, createdId)])
  expect(screen.getByRole('link', { name: 'Notiz öffnen' }).getAttribute('href')).toBe(`/notes?id=${createdId}`)
  fireEvent.click(screen.getByRole('button', { name: 'Wieder offen' }))
  await waitFor(() => expect(patches()[1]).toEqual(statusCall(items[0].id, null)))
})

it('asks for a course before a note can come from an entry without one', async () => {
  items[0] = { ...items[0], course_id: null, note_id: null }
  try {
    open()
    await screen.findByText('Synthetischer Eintrag 1')
    fireEvent.click(screen.getByRole('button', { name: `Einarbeiten: ${items[0].body}` }))
    const course = screen.getByRole('combobox', { name: `Kurs der neuen Notiz für ${items[0].body}` })
    expect(mocks.request.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(false)
    fireEvent.change(course, { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Notiz anlegen' }))
    await waitFor(() => expect(patches()).toEqual([statusCall(items[0].id, createdId)]))
  } finally {
    items[0] = jot(1)
  }
})

it('keeps the entry open and says why when the note cannot be created', async () => {
  const normal = mocks.request.getMockImplementation()!
  mocks.request.mockImplementation((path: string, options?: RequestInit) =>
    options?.method === 'POST' ? Promise.reject(new Error('Synthetic create failure')) : normal(path, options),
  )
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  fireEvent.click(screen.getByRole('button', { name: `Einarbeiten: ${items[0].body}` }))
  await screen.findByText('Synthetic create failure')
  expect(patches()).toEqual([])
})

it('shows where a worked-in entry went and reopens it', async () => {
  items[0] = { ...items[0], incorporated_at: '2026-10-01T08:00:00', incorporated_note_id: noteId, code: 'JOT-1' }
  try {
    open('/jots?view=incorporated')
    await screen.findByText('Synthetischer Eintrag 1')
    expect(screen.queryByRole('button', { name: `Einarbeiten: ${items[0].body}` })).toBeNull()
    const row = within(document.getElementById(`jot-${items[0].id}`)!)
    // The target is named once, even when it is also the entry's own note.
    expect(row.getByRole('link', { name: 'Mitschrift' }).getAttribute('href')).toBe(`/notes?id=${noteId}`)
    expect(row.getByText('JOT-1')).toBeTruthy()
    fireEvent.click(row.getByRole('button', { name: 'Wieder öffnen' }))
    await waitFor(() => expect(patches()).toEqual([statusCall(items[0].id, null)]))
  } finally {
    items[0] = jot(1)
  }
})

it('keeps cached rows and selected assignment fields visible alongside a failed refetch', async () => {
  open()
  await expandFirst()
  fireEvent.change(screen.getByRole('combobox', { name: 'Notiz für Synthetischer Eintrag 1' }), {
    target: { value: '' },
  })
  mocks.listFailure = true
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ['api', '/api/jots'] })
  })
  await screen.findByText('Synthetic refetch error')
  expect(screen.getByText('Synthetischer Eintrag 1')).toBeTruthy()
  expect((screen.getByRole('combobox', { name: 'Notiz für Synthetischer Eintrag 1' }) as HTMLSelectElement).value).toBe(
    '',
  )
  expect(document.querySelectorAll('.jot-row')).toHaveLength(20)
})

it('keeps the offline outbox intact while rendering at most 20 pending entries per page', async () => {
  mocks.pending = Array.from({ length: 45 }, (_, index) => ({ ...jot(index + 500), body: `Pending ${index}` }))
  open()
  await screen.findByText('Synthetischer Eintrag 1')
  expect(screen.queryByText('Pending 20')).toBeNull()
  expect(mocks.pending).toHaveLength(45)
  fireEvent.click(screen.getAllByRole('button', { name: 'Ältere Einträge' })[0])
  expect(screen.getByText('Pending 20')).toBeTruthy()
  expect(screen.queryByText('Pending 0')).toBeNull()
  expect(mocks.pending).toHaveLength(45)
})

it('leaves a later page that no longer holds any entry', async () => {
  open('/jots?offset=400')
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/jots'))
  await screen.findByText('Synthetischer Eintrag 1')
})
