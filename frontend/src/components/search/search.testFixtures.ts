// SPDX-License-Identifier: AGPL-3.0-or-later

import { KIND_GROUP, SEARCH_GROUPS, type HitKind, type RankedSearch, type SearchHit } from './searchModel'

/** Synthetic metadata only: no user files, notes, or network access. */
export function hitFixture(kind: HitKind, title: string, overrides: Partial<SearchHit> = {}): SearchHit {
  return {
    id: `${kind}:${title}`,
    kind,
    group: KIND_GROUP[kind],
    title,
    href: `/notes?id=${title}`,
    external: false,
    excerpt: `${title}-excerpt`,
    course_id: 1,
    course_name: 'synthetic-course',
    semester_name: null,
    date: null,
    date_role: null,
    page: null,
    version_id: null,
    done: false,
    removed: false,
    ...overrides,
  }
}

export function rankedFixture(hits: SearchHit[], overrides: Partial<RankedSearch> = {}): RankedSearch {
  return {
    hits,
    counts: Object.fromEntries(SEARCH_GROUPS.map((group) => [group, hits.filter((hit) => hit.group === group).length])),
    capped: [],
    partial: false,
    skipped: [],
    took_ms: 1,
    ...overrides,
  }
}
