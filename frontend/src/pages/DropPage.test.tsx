// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LibraryFile } from '@/lib/library'
import { guardStrayFileDrops } from '@/lib/strayFileDrops'
import { DropPage } from './DropPage'

const mocks = vi.hoisted(() => ({ files: [] as unknown[], request: vi.fn(), reload: vi.fn() }))
vi.mock('@/api', () => ({
  request: mocks.request,
  useApi: (path: string) => {
    const data = path.startsWith('/api/library/own')
      ? { folder: '/beispiel/drop', files: mocks.files }
      : path.startsWith('/api/courses/')
        ? { course: { id: 3 }, sections: [{ id: 9, name: 'Übungen' }] }
        : path.startsWith('/api/courses')
          ? { courses: [{ id: 3, name: 'Algebra', display_name: null }] }
          : { pins: [] }
    return { data, loading: false, error: null, updatedAt: 0, reload: mocks.reload }
  },
  localDate: (value: string) => value.slice(0, 10),
  dateFromApi: (value: string) => new Date(value),
  activeIntlLocale: () => 'de-DE',
}))
vi.mock('@/offlineCache', () => ({ queryClient: { invalidateQueries: vi.fn() } }))
vi.mock('@/hooks/host', () => ({ useWritableHost: () => true }))
vi.mock('@/preferences', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/preferences')>()),
  usePreferences: () => ({ modules: { courses: true } }),
}))
vi.mock('@/components/Shell', () => ({
  Shell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}))

const entry = (values: Partial<LibraryFile> & Pick<LibraryFile, 'key' | 'name'>): LibraryFile => ({
  type: 'file',
  filename: null,
  size: null,
  modified_at: '2026-10-05T10:00:00Z',
  course_id: null,
  course_name: null,
  resource_id: null,
  drop_name: null,
  imported: true,
  removed_upstream: false,
  open_url: null,
  download_url: null,
  url: null,
  clip_id: null,
  clip_revision: null,
  preview: null,
  ...values,
})
const waiting = entry({ key: 'drop:Blatt.pdf', name: 'Blatt.pdf', drop_name: 'Blatt.pdf', imported: false, size: 2400 })
const imported = entry({
  key: 'resource:7',
  name: 'Skript.pdf',
  filename: 'Skript.pdf',
  resource_id: 7,
  course_id: 3,
  course_name: 'Algebra',
  open_url: '/material/11',
  download_url: '/files/11',
})
const link = entry({
  key: 'clip:c1',
  name: 'Formelsammlung',
  type: 'link',
  url: 'https://www.example.invalid/f',
  clip_id: 'c1',
  clip_revision: 4,
})

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.files = [waiting, imported, link]
  mocks.request.mockResolvedValue({ name: 'neu.txt', resource_id: 8, version_id: 12, created_version: true })
})
afterEach(cleanup)

const open = () =>
  render(
    <MemoryRouter initialEntries={['/drop']}>
      <DropPage />
    </MemoryRouter>,
  )
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-file="${name}"]`)!

it('shows tiles with type badge, name, source and course or the way into one', () => {
  open()
  expect(within(tile('Blatt.pdf')).getByText('PDF')).toBeTruthy()
  expect(within(tile('Blatt.pdf')).getByRole('button', { name: 'Zuordnen: Blatt.pdf' })).toBeTruthy()
  expect(
    within(tile('Skript.pdf'))
      .getByRole('link', { name: /Skript\.pdf/ })
      .getAttribute('href'),
  ).toBe('/material/11')
  expect(within(tile('Skript.pdf')).getByRole('link', { name: 'Algebra' })).toBeTruthy()
  expect(tile('Formelsammlung').textContent).toContain('example.invalid · 2026-10-05')
})

it('switches to a list and remembers it', () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Liste' }))
  expect(screen.getByRole('table')).toBeTruthy()
  expect(screen.getByRole('cell', { name: '3 KB' })).toBeTruthy()
  cleanup()
  open()
  expect(screen.getByRole('table')).toBeTruthy()
})

it('filters to what still waits, to links and by words', () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: /^Noch zuordnen/ }))
  expect([...document.querySelectorAll('[data-file]')].map((item) => item.getAttribute('data-file'))).toEqual([
    'Blatt.pdf',
    'Formelsammlung',
  ])
  fireEvent.click(screen.getByRole('button', { name: /^Links/ }))
  expect(document.querySelectorAll('[data-file]')).toHaveLength(1)
  fireEvent.change(screen.getByRole('searchbox', { name: 'Dateien durchsuchen' }), { target: { value: 'nichts' } })
  expect(screen.getByText('Nichts passt zum Filter')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }))
  expect(document.querySelectorAll('[data-file]')).toHaveLength(3)
})

it('puts a waiting file into a course section and links to it', async () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Zuordnen: Blatt.pdf' }))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByRole('combobox', { name: 'Abschnitt' }), { target: { value: '9' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Zuordnen' }))
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith('/api/drop/Blatt.pdf/assign', {
      method: 'POST',
      body: JSON.stringify({ course_id: 3, section_id: 9 }),
    }),
  )
  const status = await screen.findByRole('status')
  expect(within(status).getByRole('link', { name: 'Blatt.pdf' }).getAttribute('href')).toBe('/courses/3#resource-8')
})

it('assigns a link to a course with the revision it saw', async () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Kurs wählen: Formelsammlung' }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).queryByRole('combobox', { name: 'Abschnitt' })).toBeNull()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Zuordnen' }))
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith('/api/inbox/clips/c1', {
      method: 'PATCH',
      body: JSON.stringify({ expected_revision: 4, course_id: 3, filed: true }),
    }),
  )
})

it('saves a pasted address as a link and refuses other text', async () => {
  open()
  const field = screen.getByRole('textbox', { name: 'Link einfügen oder Datei hierher ziehen' })
  fireEvent.change(field, { target: { value: 'kein link' } })
  fireEvent.click(screen.getByRole('button', { name: 'Link speichern' }))
  expect(screen.getByRole('alert').textContent).toContain('Das ist keine Web-Adresse.')
  expect(mocks.request).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: 'example.invalid/blatt' } })
  fireEvent.click(screen.getByRole('button', { name: 'Link speichern' }))
  expect(await screen.findByText('Link gespeichert.')).toBeTruthy()
  expect(mocks.request).toHaveBeenCalledWith('/api/inbox/clips', {
    method: 'POST',
    body: JSON.stringify({ kind: 'web', title: 'example.invalid – blatt', url: 'https://example.invalid/blatt' }),
  })
})

it('uploads dropped and chosen files one after another', async () => {
  open()
  const files = [new File(['a'], 'a.txt'), new File(['b'], 'b.txt')]
  const transfer = { types: ['Files'], files, dropEffect: 'none' }
  fireEvent.dragEnter(window, { dataTransfer: transfer })
  expect(screen.getByText('Zum Hinzufügen loslassen')).toBeTruthy()
  fireEvent.drop(window, { dataTransfer: transfer })
  expect(screen.queryByText('Zum Hinzufügen loslassen')).toBeNull()
  expect(await screen.findByText('2 Dateien hinzugefügt. Ordne sie jetzt einem Kurs zu.')).toBeTruthy()
  expect(mocks.request.mock.calls.map(([path]) => path)).toEqual(['/api/drop/upload', '/api/drop/upload'])
  fireEvent.change(screen.getByTestId('file-input'), { target: { files: [new File(['c'], 'c.txt')] } })
  expect(await screen.findByText('1 Datei hinzugefügt. Ordne sie jetzt einem Kurs zu.')).toBeTruthy()
})

it('names the file that could not be added', async () => {
  mocks.request.mockRejectedValueOnce(new Error('Datei ist größer als 512 MB'))
  open()
  fireEvent.change(screen.getByTestId('file-input'), { target: { files: [new File(['x'], 'film.mp4')] } })
  expect((await screen.findByRole('alert')).textContent).toContain(
    '„film.mp4“ konnte nicht hinzugefügt werden: Datei ist größer als 512 MB',
  )
})

it('refuses a file dropped where nothing takes it, but leaves handled drops alone', () => {
  const listeners = new Map<string, (event: DragEvent) => void>()
  guardStrayFileDrops({
    addEventListener: (type: string, listener: (event: DragEvent) => void) => listeners.set(type, listener),
  } as unknown as Window)
  const stray = {
    type: 'dragover',
    defaultPrevented: false,
    preventDefault: vi.fn(),
    dataTransfer: { types: ['Files'], dropEffect: 'copy' },
  }
  listeners.get('dragover')!(stray as unknown as DragEvent)
  expect(stray.preventDefault).toHaveBeenCalled()
  expect(stray.dataTransfer.dropEffect).toBe('none')
  const handled = { ...stray, defaultPrevented: true, preventDefault: vi.fn() }
  listeners.get('drop')!(handled as unknown as DragEvent)
  const text = { ...stray, preventDefault: vi.fn(), dataTransfer: { types: ['text/plain'], dropEffect: 'move' } }
  listeners.get('drop')!(text as unknown as DragEvent)
  expect(handled.preventDefault).not.toHaveBeenCalled()
  expect(text.preventDefault).not.toHaveBeenCalled()
})
