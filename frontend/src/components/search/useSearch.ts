// SPDX-License-Identifier: AGPL-3.0-or-later

/* The shared state of a search surface: filter names, hidden areas and the answer. */
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { request, useApi } from '@/api'
import { useHostOnline } from '@/hostAvailability'
import { courseName } from '@/lib/courseNames'
import { areaForPath } from '@/components/sidebarCatalog'
import { usePreferences } from '@/preferences'
import type { OfflineSearchIndex } from '@/offlineSearch'
import type { CoursesResponse } from '@/types'
import { indexedNames, offlineSearchResult } from './offlineHits'
import {
  KIND_PATH,
  pendingFilter,
  searchPath,
  suggestChips,
  takeFilters,
  withChip,
  type FilterSources,
  type HitKind,
  type SearchChip,
  type SearchGroup,
  type SearchInput,
  type SearchRequest,
} from './searchModel'
import { useRankedSearch } from './useRankedSearch'

/** Text of the lecture material, kept on this device so the search also works offline. */
export function useOfflineIndex(enabled: boolean) {
  const online = useHostOnline()
  return useQuery<OfflineSearchIndex, Error>({
    queryKey: ['api', '/api/search/offline-index'],
    queryFn: () => request<OfflineSearchIndex>('/api/search/offline-index'),
    enabled: enabled && online,
    networkMode: 'always',
    staleTime: 15 * 60 * 1000,
    meta: { offlineCache: true },
  })
}

export function useFilterSources(index: OfflineSearchIndex | undefined): FilterSources {
  const { data } = useApi<CoursesResponse>('/api/courses')
  return useMemo(
    () => ({
      courses: data?.courses
        ? data.courses.map((course) => ({
            id: course.id,
            name: courseName(course),
            aliases: [course.name, course.short_name ?? ''].filter(Boolean),
          }))
        : indexedNames(index, 'course'),
      semesters: data?.semesters
        ? data.semesters.map((semester) => ({ id: semester.id, name: semester.name }))
        : indexedNames(index, 'semester'),
    }),
    [data, index],
  )
}

export function useHiddenKinds(): HitKind[] {
  const preferences = usePreferences()
  return (Object.keys(KIND_PATH) as HitKind[]).filter((kind) => {
    const module = areaForPath(KIND_PATH[kind])?.module
    return module !== undefined && !preferences.modules[module]
  })
}

// These filter words get no suggestions; they apply once a space or Enter ends them.
const UNFINISHED = /(^|\s)(?:type|has|before):\S*$/i

/** Typed text and chips: finished filter words become chips, unfinished ones get suggestions. */
export function useFilterInput(
  value: SearchInput,
  onChange: (next: SearchInput) => void,
  sources: FilterSources,
  onGroup: (group: SearchGroup) => void,
) {
  const pending = pendingFilter(value.text)
  const { data: labels } = useApi<string[]>('/api/metadata/tags', { enabled: pending?.kind === 'label' })
  const suggestions = pending ? suggestChips(pending, sources, labels ?? []) : []
  const [dismissed, setDismissed] = useState('')
  // Escape closes the suggestions until the filter word changes.
  const suggesting = pending !== null && dismissed !== value.text && suggestions.length > 0
  useEffect(() => {
    // A complete filter may have been pasted before the course catalog loaded.
    const taken = takeFilters(value, sources)
    if (taken.text === value.text && taken.chips === value.chips && !taken.group) return
    onChange({ text: taken.text.trimEnd(), chips: taken.chips })
    if (taken.group) onGroup(taken.group)
  }, [onChange, onGroup, sources, value])
  return {
    suggestions: suggesting ? suggestions : [],
    change(text: string) {
      const taken = takeFilters({ text, chips: value.chips }, sources)
      onChange({ text: taken.text, chips: taken.chips })
      if (taken.group) onGroup(taken.group)
    },
    pick(chip: SearchChip) {
      onChange({ text: pending?.before ?? value.text, chips: withChip(value.chips, chip) })
    },
    remove(chip: SearchChip) {
      onChange({ text: value.text, chips: value.chips.filter((item) => item !== chip) })
    },
    removeLast() {
      onChange({ text: value.text, chips: value.chips.slice(0, -1) })
    },
    dismiss() {
      setDismissed(value.text)
    },
    /** Enter finishes a typed filter word that has no suggestions; true when it became a filter. */
    finish(): boolean {
      const taken = takeFilters({ text: `${value.text} `, chips: value.chips }, sources)
      if (taken.chips === value.chips && !taken.group) return false
      onChange({ text: taken.text.trimEnd(), chips: taken.chips })
      if (taken.group) onGroup(taken.group)
      return true
    },
    /** What to search for: an unfinished filter word is not part of the query. */
    query: suggesting ? pending.before : value.text.replace(UNFINISHED, '$1'),
  }
}

/** The ranked list for a request, from the host or from the text saved on this device. */
export function useSearchResults(asked: SearchRequest | null, index: OfflineSearchIndex | undefined, delay: number) {
  const online = useHostOnline()
  const path = asked ? searchPath(asked) : null
  const answer = useRankedSearch(online ? path : null, delay)
  // The path stands for the whole request, so the offline list is only rebuilt when it changes.
  const offline = useMemo(
    () => (!online && asked && path && index ? offlineSearchResult(index, asked) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [online, path, index],
  )
  if (online) return { ...answer, offline: false }
  return { data: offline, error: '', fresh: true, offline: true }
}
