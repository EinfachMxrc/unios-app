// SPDX-License-Identifier: AGPL-3.0-or-later

/* The ranked list without a connection: the saved index, shaped like the server's answer. */
import { searchOffline, type OfflineSearchIndex } from '@/offlineSearch'
import {
  KIND_GROUP,
  SEARCH_GROUPS,
  nameMatch,
  type HitKind,
  type NamedEntry,
  type RankedSearch,
  type SearchHit,
  type SearchRequest,
} from './searchModel'

/** The saved text knows courses and semesters, but no labels, questions or dates. */
export const worksOffline = ({ chips }: SearchRequest) =>
  chips.every((chip) => chip.type === 'course' || chip.type === 'semester')

export function offlineSearchResult(index: OfflineSearchIndex, asked: SearchRequest): RankedSearch {
  const course = asked.chips.find((chip) => chip.type === 'course')
  const semester = asked.chips.find((chip) => chip.type === 'semester')
  const found = worksOffline(asked)
    ? searchOffline(index, asked.text, course ? String(course.id) : '', semester ? String(semester.id) : '')
    : { hits: [], total: 0 }
  const hits = found.hits
    .map((item): SearchHit => {
      const kind: HitKind = item.kind
      const excerpt = item.excerpt || null
      return {
        id: `${kind}:${item.id}`,
        kind,
        group: KIND_GROUP[kind],
        title: kind === 'jot' ? item.excerpt : item.title,
        href: item.href,
        external: item.href.startsWith('https://'),
        excerpt,
        course_id: item.course_id,
        course_name: item.course_name,
        semester_name: item.semester_name,
        date: null,
        date_role: null,
        page: item.page_number,
        version_id: null,
        done: false,
        removed: false,
      }
    })
    .filter((hit) => !asked.exclude?.includes(hit.kind) && (!asked.titlesOnly || nameMatch(hit.title, asked.text)))
    // Title matches first; the saved order decides between equals.
    .sort((a, b) => nameMatch(b.title, asked.text) - nameMatch(a.title, asked.text))
  const counts = Object.fromEntries(
    SEARCH_GROUPS.map((group) => [group, hits.filter((hit) => hit.group === group).length]),
  )
  return {
    hits: hits.filter((hit) => !asked.group || hit.group === asked.group),
    counts,
    capped: [],
    partial: found.total > found.hits.length,
    skipped: [],
    took_ms: 0,
  }
}

/** Course and semester names for the filter chips, also from the saved index. */
export function indexedNames(index: OfflineSearchIndex | undefined, key: 'course' | 'semester'): NamedEntry[] {
  const names = new Map<number, string>()
  for (const item of index?.items ?? []) {
    const id = key === 'course' ? item.course_id : item.semester_id
    const name = key === 'course' ? item.course_name : item.semester_name
    if (id !== null && name) names.set(id, name)
  }
  return Array.from(names, ([id, name]) => ({ id, name }))
}
