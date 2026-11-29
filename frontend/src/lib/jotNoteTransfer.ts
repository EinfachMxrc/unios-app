// SPDX-License-Identifier: AGPL-3.0-or-later

import { request } from '@/api'
import { appendBlocks, docText, linkInline, paragraph, parseBody } from '@/editor/doc'
import { documentPayload, withDraftBody } from '@/lib/noteBody'
import { workingNoteDraftFor } from '@/noteDraft'
import type { Jot, NoteDetail, NotesResponse } from '@/types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY = 100_000
const TITLE_LENGTH = 80
/** Cutting at a space is only worth it when enough of the title survives. */
const WORD_CUT = TITLE_LENGTH / 2

export class JotTransferBlocked extends Error {
  readonly reason: 'localDraft' | 'hostUnavailable' | 'wrongNote' | 'tooLong'
  constructor(reason: JotTransferBlocked['reason']) {
    super(reason)
    this.reason = reason
  }
}

export function jotSourceHref(id: string): string {
  if (!UUID.test(id)) throw new Error('Invalid jot identity')
  return `/jots#jot-${id.toLowerCase()}`
}

/** Exact source identity also makes an explicit retry safe after a lost ACK. */
export function includesJotSource(body: string, id: string): boolean {
  return body.includes(`"href":${JSON.stringify(jotSourceHref(id))}`)
}

function appendJot(body: string, jot: Pick<Jot, 'id' | 'body'>, sourceLabel: string): string {
  const paragraphs = jot.body.split(/\n{2,}/).filter((part) => part.trim())
  const next = appendBlocks(body, [
    ...paragraphs.map((part) => paragraph(part.trim())),
    paragraph([linkInline(sourceLabel, jotSourceHref(jot.id))]),
  ])
  if (docText(parseBody(next)).length > MAX_BODY) throw new JotTransferBlocked('tooLong')
  return next
}

function requireNoLocalDraft(id: string) {
  if (workingNoteDraftFor(id)) throw new JotTransferBlocked('localDraft')
}

async function writerGeneration(signal?: AbortSignal): Promise<number> {
  const host = await request<{ mode: string; generation: number | null }>('/api/host', { cache: 'no-store', signal })
  if (host.mode !== 'host' || !Number.isSafeInteger(host.generation) || host.generation === null || host.generation < 1)
    throw new JotTransferBlocked('hostUnavailable')
  return host.generation
}

/**
 * Copy is an explicit versioned note edit. Assignment remains a separate
 * metadata action; neither the original jot nor its existing relation changes.
 */
export async function transferJotToNote(
  jot: Pick<Jot, 'id' | 'body'>,
  noteId: string,
  courseId: number,
  sourceLabel: string,
  signal?: AbortSignal,
): Promise<{
  detail: NoteDetail
  alreadyLinked: boolean
}> {
  requireNoLocalDraft(noteId)
  const generation = await writerGeneration(signal)
  const detail = withDraftBody(await request<NoteDetail>(`/api/notes/${noteId}`, { cache: 'no-store', signal }))
  if (
    detail.note.id !== noteId ||
    detail.note.course_id !== courseId ||
    detail.selected_revision !== detail.note.current_revision
  )
    throw new JotTransferBlocked('wrongNote')
  requireNoLocalDraft(noteId)
  if (includesJotSource(detail.body, jot.id)) return { detail, alreadyLinked: true }
  const body = appendJot(detail.body, jot, sourceLabel)
  // request() may await host verification. A draft created during the request
  // stays untouched; a later draft save still has its own revision fence.
  // Concurrent server edits/host changes fail the existing revision/lease fence.
  const saved = await request<NoteDetail>(`/api/notes/${noteId}`, {
    method: 'PUT',
    signal,
    headers: { 'X-UniOS-Lease-Generation': String(generation) },
    body: JSON.stringify({
      title: detail.note.title,
      document: documentPayload(body),
      expected_revision: detail.note.current_revision,
    }),
  })
  return { detail: withDraftBody(saved), alreadyLinked: false }
}

/** A new note is named after the first line the student wrote. */
export function jotNoteTitle(body: string, fallback: string): string {
  const line = body
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find(Boolean)
  if (!line) return fallback
  if (line.length <= TITLE_LENGTH) return line
  const cut = line.slice(0, TITLE_LENGTH)
  const space = cut.lastIndexOf(' ')
  return `${(space > WORD_CUT ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** A note an earlier attempt already created, even if its answer never arrived. */
async function existingJotNote(
  jotId: string,
  courseId: number,
  title: string,
  signal?: AbortSignal,
): Promise<NoteDetail | null> {
  const query = new URLSearchParams({ course_id: String(courseId), q: title, limit: '10' })
  const found = await request<NotesResponse>(`/api/notes?${query}`, { cache: 'no-store', signal })
  for (const note of found.notes.filter((item) => item.title === title)) {
    const detail = withDraftBody(await request<NoteDetail>(`/api/notes/${note.id}`, { cache: 'no-store', signal }))
    if (includesJotSource(detail.body, jotId)) return detail
  }
  return null
}

/** Turn a quick note into its own note; repeating the request finds that note again. */
export async function createNoteFromJot(
  jot: Pick<Jot, 'id' | 'body'>,
  courseId: number,
  title: string,
  sourceLabel: string,
  signal?: AbortSignal,
): Promise<{ detail: NoteDetail; alreadyLinked: boolean }> {
  const generation = await writerGeneration(signal)
  const existing = await existingJotNote(jot.id, courseId, title, signal)
  if (existing) return { detail: existing, alreadyLinked: true }
  const created = await request<NoteDetail>('/api/notes', {
    method: 'POST',
    signal,
    headers: { 'X-UniOS-Lease-Generation': String(generation) },
    body: JSON.stringify({
      course_id: courseId,
      resource_id: null,
      title,
      document: documentPayload(appendJot('', jot, sourceLabel)),
    }),
  })
  return { detail: withDraftBody(created), alreadyLinked: false }
}

/** Mark a quick note as worked into that note, or open it again with `null`. */
export function setJotIncorporated(jotId: string, noteId: string | null, signal?: AbortSignal): Promise<Jot> {
  return request<Jot>(`/api/jots/${jotId}/status`, {
    method: 'PATCH',
    signal,
    body: JSON.stringify({ incorporated: noteId !== null, note_id: noteId }),
  })
}
