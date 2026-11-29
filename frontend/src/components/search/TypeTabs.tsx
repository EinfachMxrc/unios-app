// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef } from 'react'
import { useT } from '@/i18n/useT'
import { SEARCH_GROUPS, type RankedSearch, type SearchGroup } from './searchModel'

export const GROUP_LABELS = {
  notes: 'tabNotes',
  material: 'tabMaterial',
  tasks: 'tabTasks',
  dates: 'tabDates',
  cards: 'tabCards',
  courses: 'tabCourses',
  other: 'tabOther',
} as const

/** Tab and Shift+Tab walk through these; null stands for "all". */
export function nextGroup(current: SearchGroup | null, step: number): SearchGroup | null {
  const order = [null, ...SEARCH_GROUPS]
  return order[(order.indexOf(current) + step + order.length) % order.length]
}

export function TypeTabs({
  group,
  onGroup,
  result,
  listId,
}: {
  group: SearchGroup | null
  onGroup: (group: SearchGroup | null) => void
  result: RankedSearch | null
  listId: string
}) {
  const { t } = useT('search')
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // On narrow screens the row scrolls; the chosen tab stays in sight.
    row.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [group])
  const total = result ? Object.values(result.counts).reduce((sum, count) => sum + count, 0) : 0
  const shown = (key: SearchGroup | null) => {
    if (!result) return ''
    const count = key ? (result.counts[key] ?? 0) : total
    const more = key ? result.capped.includes(key) : result.capped.length > 0
    return `${count}${more ? '+' : ''}`
  }
  return (
    <div className="search-tabs" role="tablist" aria-label={t('tabsLabel')} ref={row}>
      {[null, ...SEARCH_GROUPS].map((key) => (
        <button
          type="button"
          role="tab"
          key={key ?? 'all'}
          tabIndex={-1}
          aria-selected={group === key}
          aria-controls={listId}
          data-empty={result && shown(key) === '0' ? true : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onGroup(key)}
        >
          <span>{key ? t(GROUP_LABELS[key]) : t('tabAll')}</span>
          {result && <small aria-hidden="true">{shown(key)}</small>}
        </button>
      ))}
    </div>
  )
}
