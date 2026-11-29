// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepDraft, rememberVolatileNoteDraft } from '@/noteDraft'
import { docText, docFromApi } from '@/editor/doc'
import type { NoteDetail } from '@/types'
import {
  createNoteFromJot,
  includesJotSource,
  jotNoteTitle,
  JotTransferBlocked,
  setJotIncorporated,
  transferJotToNote,
} from './jotNoteTransfer'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/api', () => ({ request: mocks.request }))
const jot = { id: 'aaaaaaaa-0000-0000-0000-000000000001', body: 'Was ist ein Eigenvektor?\nMeine Frage' }
const noteId = 'bbbbbbbb-0000-0000-0000-000000000002'
const href = `/jots#jot-${jot.id}`
const docOf = (text: string) => ({
  version: 1,
  blocks: [{ id: 'para0001', type: 'paragraph', props: {}, content: [{ type: 'text', text }], children: [] }],
})
/** What the host returns for a document it just stored. */
const stored = (document: unknown, revision = 8): NoteDetail => ({
  ...detail('', revision),
  document: document as NoteDetail['document'],
  body: docText(docFromApi(document)),
})
function detail(body = 'Vorhandene Mitschrift', revision = 7): NoteDetail {
  return {
    note: {
      id: noteId,
      course_id: 3,
      course_name: 'Synthetischer Kurs',
      resource_id: null,
      title: 'Mein Titel',
      current_revision: revision,
      created_at: '',
      updated_at: '',
    },
    body,
    document: docOf(body),
    selected_revision: revision,
    versions: [],
  }
}
function workingDraft() {
  return {
    noteId,
    baseRevision: 7,
    baseTitle: 'Mein Titel',
    baseBody: 'Vorhandene Mitschrift',
    title: 'Lokaler Titel',
    body: 'UNSAVED DEVICE TEXT',
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
beforeEach(() => {
  localStorage.clear()
  window.dispatchEvent(new Event('unios:workspace-cleared'))
  vi.clearAllMocks()
  mocks.request.mockImplementation((path: string, options?: RequestInit) =>
    Promise.resolve(
      path === '/api/host'
        ? { mode: 'host', generation: 12 }
        : options?.method === 'PUT'
          ? stored(JSON.parse(options.body as string).document)
          : detail(),
    ),
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  window.dispatchEvent(new Event('unios:workspace-cleared'))
})

it('appends exact text and the UUID source, preserves the title and binds the live revision and host generation', async () => {
  const result = await transferJotToNote(jot, noteId, 3, 'Original')
  expect(mocks.request.mock.calls.map((call) => call[0])).toEqual([
    '/api/host',
    `/api/notes/${noteId}`,
    `/api/notes/${noteId}`,
  ])
  const options = mocks.request.mock.calls[2][1]
  expect(options.method).toBe('PUT')
  expect(options.headers).toEqual({ 'X-UniOS-Lease-Generation': '12' })
  const sent = JSON.parse(options.body)
  expect(sent).toMatchObject({ title: 'Mein Titel', expected_revision: 7 })
  expect(sent.body).toBeUndefined()
  expect(docText(docFromApi(sent.document))).toBe(`Vorhandene Mitschrift\n${jot.body}\nOriginal`)
  expect(JSON.stringify(sent.document)).toContain(`"href":"${href}"`)
  expect(result.alreadyLinked).toBe(false)
  expect(result.detail.note.current_revision).toBe(8)
  expect(jot.body).toBe('Was ist ein Eigenvektor?\nMeine Frage')
  expect(localStorage.length).toBe(0)
})

it.each(['persistent', 'volatile'])('blocks a %s local draft before making a request and retains it', async (kind) => {
  if (kind === 'persistent') keepDraft(workingDraft())
  else rememberVolatileNoteDraft(workingDraft())
  const before = localStorage.getItem(`unios:note-draft:v1:${noteId}`)
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toMatchObject({ reason: 'localDraft' })
  expect(mocks.request).not.toHaveBeenCalled()
  expect(localStorage.getItem(`unios:note-draft:v1:${noteId}`)).toBe(before)
})

it('blocks a local draft created while the live note read is pending', async () => {
  const read = deferred<NoteDetail>()
  mocks.request.mockImplementation((path) =>
    path === '/api/host' ? Promise.resolve({ mode: 'host', generation: 12 }) : read.promise,
  )
  const pending = transferJotToNote(jot, noteId, 3, 'Original')
  await vi.waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2))
  keepDraft(workingDraft())
  read.resolve(detail())
  await expect(pending).rejects.toMatchObject({ reason: 'localDraft' })
  expect(mocks.request).toHaveBeenCalledTimes(2)
})

it.each(['other-note', 'other-course', 'historical'])('rejects a %s result without a write', async (scenario) => {
  const wrong = detail()
  if (scenario === 'other-note') wrong.note.id = 'cccccccc-0000-0000-0000-000000000003'
  if (scenario === 'other-course') wrong.note.course_id = 4
  if (scenario === 'historical') wrong.selected_revision = 6
  mocks.request.mockResolvedValueOnce({ mode: 'host', generation: 12 }).mockResolvedValueOnce(wrong)
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toMatchObject({ reason: 'wrongNote' })
  expect(mocks.request).toHaveBeenCalledTimes(2)
})

it.each([
  { mode: 'standby', generation: 12 },
  { mode: 'host', generation: null },
])('rejects unavailable host %j', async (host) => {
  mocks.request.mockResolvedValueOnce(host)
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toMatchObject({ reason: 'hostUnavailable' })
  expect(mocks.request).toHaveBeenCalledTimes(1)
})

it('lets the existing revision/lease conflict fail without retrying or replacing any draft', async () => {
  mocks.request
    .mockResolvedValueOnce({ mode: 'host', generation: 12 })
    .mockResolvedValueOnce(detail())
    .mockRejectedValueOnce(new Error('409 version conflict'))
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toThrow('409 version conflict')
  expect(mocks.request).toHaveBeenCalledTimes(3)
  expect(localStorage.length).toBe(0)
})

it('after a lost write ACK explicitly retries the live read and does not append the same UUID twice', async () => {
  let server = detail()
  let writes = 0
  mocks.request.mockImplementation((path: string, options?: RequestInit) => {
    if (path === '/api/host') return Promise.resolve({ mode: 'host', generation: 12 })
    if (options?.method === 'PUT') {
      writes++
      server = stored(JSON.parse(options.body as string).document)
      return Promise.reject(new Error('ACK lost'))
    }
    return Promise.resolve(server)
  })
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toThrow('ACK lost')
  const retry = await transferJotToNote(jot, noteId, 3, 'Original')
  expect(retry.alreadyLinked).toBe(true)
  expect(writes).toBe(1)
  expect(JSON.stringify(server.document).split(href)).toHaveLength(2)
  expect(
    includesJotSource(JSON.stringify({ href: '/jots#jot-aaaaaaaa-0000-0000-0000-000000000011' }).slice(1, -1), jot.id),
  ).toBe(false)
})

it('rejects a too-long append without writing', async () => {
  mocks.request
    .mockResolvedValueOnce({ mode: 'host', generation: 12 })
    .mockResolvedValueOnce(detail('x'.repeat(100_000)))
  await expect(transferJotToNote(jot, noteId, 3, 'Original')).rejects.toBeInstanceOf(JotTransferBlocked)
  expect(mocks.request).toHaveBeenCalledTimes(2)
})

/** A host that stores the created note and lets the search find it again. */
function noteHost(options: { loseAnswer?: boolean } = {}) {
  const notes: NoteDetail[] = []
  let creates = 0
  mocks.request.mockImplementation((path: string, init?: RequestInit) => {
    if (path === '/api/host') return Promise.resolve({ mode: 'host', generation: 12 })
    if (path === '/api/notes' && init?.method === 'POST') {
      creates++
      const sent = JSON.parse(init.body as string)
      const made = stored(sent.document, 1)
      made.note.title = sent.title
      notes.push(made)
      return options.loseAnswer && creates === 1 ? Promise.reject(new Error('ACK lost')) : Promise.resolve(made)
    }
    if (path.startsWith('/api/notes?')) return Promise.resolve({ notes: notes.map((item) => item.note), courses: [] })
    return Promise.resolve(notes[0])
  })
  return { creates: () => creates }
}

it('creates one note named after the first line, holding the text and the source link', async () => {
  noteHost()
  const title = jotNoteTitle(jot.body, 'Schnellnotiz')
  expect(title).toBe('Was ist ein Eigenvektor?')
  const result = await createNoteFromJot(jot, 3, title, 'Original')
  expect(result.alreadyLinked).toBe(false)
  const [path, init] = mocks.request.mock.calls.find((call) => call[1]?.method === 'POST')!
  expect(path).toBe('/api/notes')
  expect(init.headers).toEqual({ 'X-UniOS-Lease-Generation': '12' })
  const sent = JSON.parse(init.body)
  expect(sent).toMatchObject({ course_id: 3, resource_id: null, title })
  expect(docText(docFromApi(sent.document))).toBe(`${jot.body}\nOriginal`)
  expect(JSON.stringify(sent.document)).toContain(`"href":"${href}"`)
  expect(localStorage.length).toBe(0)
})

it('after a lost create ACK finds the note it already made instead of creating a second one', async () => {
  const host = noteHost({ loseAnswer: true })
  await expect(createNoteFromJot(jot, 3, 'Titel', 'Original')).rejects.toThrow('ACK lost')
  const retry = await createNoteFromJot(jot, 3, 'Titel', 'Original')
  expect(retry.alreadyLinked).toBe(true)
  expect(host.creates()).toBe(1)
})

it('does not create a note on a device that may not write', async () => {
  mocks.request.mockResolvedValueOnce({ mode: 'standby', generation: 12 })
  await expect(createNoteFromJot(jot, 3, 'Titel', 'Original')).rejects.toMatchObject({ reason: 'hostUnavailable' })
  expect(mocks.request).toHaveBeenCalledTimes(1)
})

it.each([
  ['', 'Schnellnotiz'],
  ['\n  \n Zweite Zeile zählt \nRest', 'Zweite Zeile zählt'],
  ['Wort '.repeat(30), `${'Wort '.repeat(15)}Wort…`],
  ['x'.repeat(200), `${'x'.repeat(80)}…`],
])('names a note after %j', (body, expected) => {
  expect(jotNoteTitle(body, 'Schnellnotiz')).toBe(expected)
})

it.each([noteId, null])('sends the status for note %s', async (target) => {
  await setJotIncorporated(jot.id, target)
  expect(mocks.request).toHaveBeenCalledWith(`/api/jots/${jot.id}/status`, {
    method: 'PATCH',
    signal: undefined,
    body: JSON.stringify({ incorporated: target !== null, note_id: target }),
  })
})
