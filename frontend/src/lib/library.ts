// SPDX-License-Identifier: AGPL-3.0-or-later

import { request } from '@/api'
import { queryClient } from '@/offlineCache'
import type { components } from '@/generated/api'

export type LibraryFile = components['schemas']['LibraryFile']
export type OwnFiles = components['schemas']['OwnFiles']
export type Documents = components['schemas']['Documents']

/** Everything that shows files or their course, refreshed after a change here. */
export function refreshLibrary() {
  return queryClient.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === 'api' &&
      typeof query.queryKey[1] === 'string' &&
      /^\/api\/(library|drop|inbox|courses|pins|search)/.test(query.queryKey[1]),
  })
}

/** The short type label on a tile: the file extension, or what kind of entry it is. */
export function fileBadge(file: Pick<LibraryFile, 'type' | 'name' | 'filename'>): string | null {
  if (file.type === 'link') return null
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(file.filename ?? file.name)
  return match ? match[1].toUpperCase() : null
}

export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** A typed or pasted web address with a scheme, or null when it is not one. */
export function webAddress(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text)) return null
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(candidate)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

/** A readable name made from the address alone; nothing is fetched. */
export function linkTitle(url: string): string {
  const parsed = new URL(url)
  const last = parsed.pathname.split('/').filter(Boolean).pop()
  let leaf = last ?? ''
  try {
    leaf = decodeURIComponent(leaf)
  } catch {
    /* keep the encoded form */
  }
  const host = linkHost(url)
  return (leaf ? `${host} – ${leaf}` : host).slice(0, 300)
}

export async function addLink(url: string) {
  await request('/api/inbox/clips', {
    method: 'POST',
    body: JSON.stringify({ kind: 'web', title: linkTitle(url), url }),
  })
  void refreshLibrary()
}

export async function uploadFile(file: File) {
  const body = new FormData()
  body.append('file', file, file.name)
  const saved = await request<{ name: string }>('/api/drop/upload', { method: 'POST', body })
  void refreshLibrary()
  return saved.name
}

export async function assignDropFile(name: string, courseId: number, sectionId: number | null) {
  const result = await request<{ resource_id: number; version_id: number; created_version: boolean }>(
    `/api/drop/${encodeURIComponent(name)}/assign`,
    { method: 'POST', body: JSON.stringify({ course_id: courseId, section_id: sectionId }) },
  )
  void refreshLibrary()
  return result
}

export async function assignLink(clipId: string, revision: number, courseId: number) {
  await request(`/api/inbox/clips/${encodeURIComponent(clipId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ expected_revision: revision, course_id: courseId, filed: true }),
  })
  void refreshLibrary()
}
