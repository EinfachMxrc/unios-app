// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock3 } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { StudyPeekLink } from '@/components/StudyPeekLink'
import { HitContent } from '@/components/search/HitContent'
import { nameMatch, type SearchHit } from '@/components/search/searchModel'
import { isWebAddress } from '@/components/search/useOpenTarget'
import { sidebarCatalog } from '@/components/sidebarCatalog'
import { matchesMensa } from '@/lib/mensa'
import { matchesRooms } from '@/lib/rooms'
import type { RecentObject } from '@/lib/recentObjects'
import { usePreferences } from '@/preferences'

/** Sections of the app whose name was typed, such as the cafeteria or the free rooms. */
export function useAreaMatches(query: string) {
  const preferences = usePreferences()
  const { t: tShell } = useT('shell')
  const { t: tMore } = useT('more')
  const { t: tNav } = useT('nav')
  if (!query.trim()) return []
  return sidebarCatalog(preferences, tNav, tShell, tMore)
    .filter(
      (area) =>
        area.to !== '/search' &&
        (nameMatch(area.label, query) >= 2 ||
          (area.to === '/mensa' && matchesMensa(query)) ||
          (area.to === '/rooms' && matchesRooms(query))),
    )
    .slice(0, 4)
}

export function AreaMatches({ areas }: { areas: ReturnType<typeof useAreaMatches> }) {
  const { t } = useT('commandPalette')
  if (!areas.length) return null
  return (
    <ul className="search-areas" aria-label={t('goTo')}>
      {areas.map(({ id, to, label, icon: Icon }) => (
        <li key={id}>
          <Link to={to}>
            <Icon size={15} aria-hidden="true" />
            <span>{label}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function HitRow({ hit, query }: { hit: SearchHit; query: string }) {
  const { t } = useT('search')
  const content = <HitContent hit={hit} query={query} />
  return (
    <li className="search-result" data-kind={hit.kind}>
      {isWebAddress(hit.href) ? (
        <a className="search-hit-link" href={hit.href} target="_blank" rel="noreferrer">
          {content}
        </a>
      ) : hit.kind === 'note' ? (
        // Notes can be glanced at without leaving the results.
        <StudyPeekLink id={hit.id.slice('note:'.length)} className="search-hit-link">
          {content}
        </StudyPeekLink>
      ) : (
        <Link className="search-hit-link" to={hit.href}>
          {content}
        </Link>
      )}
      {hit.kind === 'document' && hit.version_id !== null && (
        <a className="search-hit-extra" href={`/files/${hit.version_id}/markdown`}>
          {t('openMarkdown')} <ArrowRight size={12} aria-hidden="true" />
        </a>
      )}
    </li>
  )
}

export function ResultList({
  heading,
  hits,
  query = '',
  recents,
  empty,
}: {
  heading: string
  hits?: SearchHit[]
  query?: string
  recents?: RecentObject[]
  empty?: ReactNode
}) {
  if (!hits?.length && !recents?.length) return empty ?? null
  return (
    <section className="search-results" aria-label={heading}>
      <h2>{heading}</h2>
      <ul>
        {hits?.map((hit) => (
          <HitRow key={hit.id} hit={hit} query={query} />
        ))}
        {recents?.map((item) => (
          <li className="search-result" key={item.to}>
            <Link className="search-hit-link" to={item.to}>
              <span className="hit-icon" aria-hidden="true">
                <Clock3 size={16} />
              </span>
              <span className="hit-text">
                <strong>{item.title}</strong>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
