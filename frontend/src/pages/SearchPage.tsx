// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * The results page: the same ranked list, type tabs and filter chips as the
 * palette, with room to read passages and to share the address.
 */
import './SearchPage.css'
import '@/components/search/search.css'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Search as SearchIcon } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { useHostOnline } from '@/hostAvailability'
import { useRecentObjects } from '@/lib/recentObjects'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { worksOffline } from '@/components/search/offlineHits'
import { SearchField, useChipLabel } from '@/components/search/SearchField'
import { TypeTabs, nextGroup } from '@/components/search/TypeTabs'
import {
  chipKey,
  readPageParams,
  resultsPageParams,
  type SearchGroup,
  type SearchInput,
} from '@/components/search/searchModel'
import { useListHighlight } from '@/components/search/useListHighlight'
import { useOpenTarget } from '@/components/search/useOpenTarget'
import {
  useFilterInput,
  useFilterSources,
  useHiddenKinds,
  useOfflineIndex,
  useSearchResults,
} from '@/components/search/useSearch'
import { AreaMatches, ResultList, useAreaMatches } from './search/SearchResults'

const PAGE_SIZE = 50
const MAX_RESULTS = 200
const SEARCH_DELAY = 150
const SUGGESTIONS_ID = 'search-suggestions'

type PageSearch = SearchInput & { group: SearchGroup | null }

export function SearchPage() {
  const { t } = useT('search')
  const online = useHostOnline()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const offlineIndex = useOfflineIndex(true)
  const sources = useFilterSources(offlineIndex.data)
  const [value, setValue] = useState<PageSearch>(() => readPageParams(params, sources))
  const [limit, setLimit] = useState(PAGE_SIZE)
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const edited = useRef(false)
  const follow = useOpenTarget()
  // Both callbacks of one keystroke build on the same latest value.
  const latest = useRef(value)
  latest.current = value

  // Following a link to this page (sidebar, palette, history) replaces the search;
  // the address this page wrote itself leaves the typed text alone.
  useEffect(() => {
    if (location.search.slice(1) === resultsPageParams(latest.current).toString()) return
    edited.current = false
    setValue(readPageParams(new URLSearchParams(location.search), sources))
    setLimit(PAGE_SIZE)
    // The names are applied by the effect below once the courses are known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  // Course names in an address can only be read after the courses have loaded.
  useEffect(() => {
    if (!edited.current) setValue(readPageParams(new URLSearchParams(location.search), sources))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources])

  function change(next: PageSearch) {
    edited.current = true
    setValue(next)
    setLimit(PAGE_SIZE)
    setParams(resultsPageParams(next), { replace: true, state: { searchSync: true }, preventScrollReset: true })
  }
  const filters = useFilterInput(
    value,
    (next) => {
      latest.current = { ...latest.current, ...next }
      change(latest.current)
    },
    sources,
    (group) => {
      latest.current = { ...latest.current, group }
      change(latest.current)
    },
  )
  const highlight = useListHighlight(filters.suggestions.map((chip, index) => `suggestion-${index}-${chip.type}`))
  const chipLabel = useChipLabel()

  const hidden = useHiddenKinds()
  const asked = { text: filters.query, chips: value.chips, group: value.group, exclude: hidden, limit }
  const search = useSearchResults(asked, offlineIndex.data, SEARCH_DELAY)
  const asking = Boolean(filters.query.trim()) || value.chips.length > 0
  const areas = useAreaMatches(value.group || value.chips.length ? '' : filters.query)
  const recents = useRecentObjects()
  const hits = asking ? (search.data?.hits ?? []) : []
  const total = search.data
    ? value.group
      ? (search.data.counts[value.group] ?? 0)
      : Object.values(search.data.counts).reduce((sum, count) => sum + count, 0)
    : 0

  const links = () => [...(results.current?.querySelectorAll<HTMLElement>('.search-areas a, .search-hit-link') ?? [])]
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    const suggesting = filters.suggestions.length > 0
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (suggesting) highlight.move(event.key === 'ArrowDown' ? 1 : -1)
      else if (event.key === 'ArrowDown') links()[0]?.focus()
    } else if (event.key === 'Tab' && !suggesting && (value.text || value.chips.length)) {
      event.preventDefault()
      change({ ...value, group: nextGroup(value.group, event.shiftKey ? -1 : 1) })
    } else if (event.key === 'Backspace' && !value.text && value.chips.length) {
      event.preventDefault()
      filters.removeLast()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      // Escape closes suggestions first, then leaves the field so Tab moves on.
      if (suggesting) filters.dismiss()
      else input.current?.blur()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (suggesting) {
        const index = Number(highlight.active?.split('-')[1] ?? 0)
        filters.pick(filters.suggestions[index])
      } else if (!filters.finish() && search.fresh) {
        const first = areas[0]?.to ?? hits[0]?.href
        if (first) follow(first, event.ctrlKey || event.metaKey)
      }
    }
  }
  function moveThroughResults(event: KeyboardEvent<HTMLDivElement>) {
    const list = links()
    const index = list.indexOf(event.target as HTMLElement)
    if (index < 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = index + (event.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) input.current?.focus()
      else list[Math.min(next, list.length - 1)].focus()
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      const to = (event.target as HTMLElement).getAttribute('href')
      if (to) {
        event.preventDefault()
        follow(to, true)
      }
    }
  }

  const offlineMissing = !online && !offlineIndex.data
  return (
    <Shell title={t('title')} description={t('description')} cachedAt={online ? 0 : offlineIndex.dataUpdatedAt}>
      <div className="search-page">
        <div className="search-page-head">
          <SearchField
            inputRef={input}
            label={t('fieldLabel')}
            placeholder={t('fieldPlaceholder')}
            value={value.text}
            chips={value.chips.map((chip) =>
              chip.type === 'course' || chip.type === 'semester'
                ? {
                    ...chip,
                    name:
                      (chip.type === 'course' ? sources.courses : sources.semesters).find(
                        (entry) => entry.id === chip.id,
                      )?.name ?? chip.name,
                  }
                : chip,
            )}
            list={filters.suggestions.length ? { id: SUGGESTIONS_ID, activeId: highlight.active } : undefined}
            onChange={filters.change}
            onRemove={(chip) =>
              change({ ...value, chips: value.chips.filter((item) => chipKey(item) !== chipKey(chip)) })
            }
            onKeyDown={onKeyDown}
          />
          {filters.suggestions.length > 0 && (
            <div className="search-suggestions" id={SUGGESTIONS_ID} role="listbox" aria-label={t('suggestCourses')}>
              {filters.suggestions.map((chip, index) => {
                const id = `suggestion-${index}-${chip.type}`
                return (
                  <div
                    key={id}
                    id={id}
                    role="option"
                    aria-selected={highlight.active === id}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => highlight.point(id)}
                    onClick={() => filters.pick(chip)}
                  >
                    {chipLabel(chip)}
                  </div>
                )
              })}
            </div>
          )}
          <TypeTabs
            group={value.group}
            onGroup={(group) => change({ ...value, group })}
            result={asking ? search.data : null}
            listId="search-results"
          />
        </div>
        <p className="search-page-help">
          {t('filterHelp')}{' '}
          <span role="status">
            {!online
              ? t('offlineSearching')
              : offlineIndex.data
                ? t('offlineSearchable')
                : offlineIndex.isFetching
                  ? t('preparingOfflineSearch')
                  : t('offlineSearchUnavailable')}
          </span>
        </p>
        <div id="search-results" ref={results} onKeyDown={moveThroughResults} data-busy={!search.fresh || undefined}>
          {!asking ? (
            <ResultList
              heading={t('recentTitle')}
              recents={recents}
              empty={<Empty icon={SearchIcon} title={t('startTitle')} text={t('startText')} />}
            />
          ) : offlineMissing ? (
            <Empty icon={SearchIcon} title={t('offlineNotReadyTitle')} text={t('offlineNotReadyText')} />
          ) : !online && !worksOffline(asked) ? (
            <Empty icon={SearchIcon} title={t('noResultsTitle')} text={t('offlineFilter')} />
          ) : search.error ? (
            <Failure message={t('failed', { error: search.error })} />
          ) : !search.data ? (
            <Loading variant="rows" />
          ) : (
            <>
              <AreaMatches areas={areas} />
              {search.data.partial && <p className="search-page-state">{t('partial')}</p>}
              {hits.length ? (
                <ResultList
                  heading={t(total > hits.length ? 'resultsShown' : 'resultsCount', { count: hits.length })}
                  hits={hits}
                  query={filters.query}
                />
              ) : (
                !areas.length && (
                  <Empty
                    icon={SearchIcon}
                    title={t('noResultsTitle')}
                    text={t('noResultsText')}
                    action={
                      value.chips.length > 0 && (
                        <Button variant="outline" onClick={() => change({ ...value, chips: [] })}>
                          {t('clearFilters')}
                        </Button>
                      )
                    }
                  />
                )
              )}
              {total > hits.length && hits.length >= limit && limit < MAX_RESULTS && (
                <Button variant="outline" className="search-more" onClick={() => setLimit(limit + PAGE_SIZE)}>
                  {t('showMore')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </Shell>
  )
}
