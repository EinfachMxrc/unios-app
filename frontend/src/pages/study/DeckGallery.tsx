// SPDX-License-Identifier: AGPL-3.0-or-later

import { Layers } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { localDate, useApi } from '@/api'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useHostOnline } from '@/hostAvailability'
import { focusQuery } from '@/lib/learningFocus'
import type { useLearningFocus } from '@/components/LearningFocusBar'
import { DeckTile } from './DeckTile'
import { DECKS_PATH, groupDecks, visibleDecks, type DeckSummaries, type DeckSummary } from './deckModel'

const WITHOUT_COURSE = 'none'

function DeckSection({ id, title, decks, query }: { id: string; title: string; decks: DeckSummary[]; query: string }) {
  if (!decks.length) return null
  return (
    <section className="deck-section" aria-labelledby={id}>
      <div className="deck-section-head">
        <h2 id={id}>{title}</h2>
        <span aria-hidden="true">{decks.length}</span>
      </div>
      <ul className="deck-grid">
        {decks.map((deck) => (
          <DeckTile key={deck.deck_id} deck={deck} focusQuery={query} />
        ))}
      </ul>
    </section>
  )
}

/** Every deck as a tile: what is ready first, what is finished afterwards. */
export function DeckGallery({ focus }: { focus: ReturnType<typeof useLearningFocus> }) {
  const { t } = useT('study')
  const { t: learning } = useT('learning')
  const online = useHostOnline()
  const [params, setParams] = useSearchParams()
  const { data, error, loading, updatedAt, reload } = useApi<DeckSummaries>(DECKS_PATH)

  if (focus.requested && (!focus.reference || focus.error))
    return <Failure message={learning('focusContextUnavailable')} />
  if ((focus.requested && !focus.data) || (loading && !data)) return <Loading variant="rows" />
  if (!data) return error ? <Failure message={error} retry={reload} /> : null

  const scope = focus.requested ? focus.data?.card_scope.decks.map((item) => item.deck_id) : undefined
  const decks = visibleDecks(data.decks).filter((deck) => !scope || scope.includes(deck.deck_id))
  const courses = [...new Map(decks.flatMap((deck) => (deck.course ? [[deck.course.id, deck.course]] : []))).values()]
  const selected = focus.requested ? '' : (params.get('course') ?? '')
  const unfiled = decks.some((deck) => !deck.course)
  // A filter helps only when there are at least two groups to choose between.
  const filterable = !focus.requested && (courses.length + Number(unfiled) > 1 || Boolean(selected))
  const filtered = decks.filter(
    (deck) => !selected || (selected === WITHOUT_COURSE ? !deck.course : String(deck.course?.id) === selected),
  )
  const { ready, done } = groupDecks(filtered)
  const query = focus.reference ? `?${focusQuery(focus.reference)}` : ''

  function choose(value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set('course', value)
      else next.delete('course')
      return next
    })
  }

  return (
    <div className="deck-gallery">
      {focus.requested && <p className="muted-text">{learning('focusDeckScopeHint')}</p>}
      {!online && (
        <p className="deck-offline" role="status">
          {t('deckOverviewOfflineText')}{' '}
          {updatedAt > 0 && t('deckSnapshotText', { date: localDate(new Date(updatedAt).toISOString()) })}
        </p>
      )}
      {filterable && (
        <label className="deck-filter">
          {t('filterCourse')}
          <select className="native-select" value={selected} onChange={(event) => choose(event.target.value)}>
            <option value="">{t('filterAll')}</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
            {unfiled && <option value={WITHOUT_COURSE}>{t('filterNone')}</option>}
          </select>
        </label>
      )}
      {!decks.length ? (
        <Empty
          icon={Layers}
          title={focus.requested ? learning('focusCardsEmpty') : t('noDecksTitle')}
          text={focus.requested ? learning('focusDeckScopeHint') : t('noDecksText')}
        />
      ) : !filtered.length ? (
        <Empty
          icon={Layers}
          title={t('filterEmptyTitle')}
          text={t('filterEmptyText')}
          action={
            <Button variant="outline" onClick={() => choose('')}>
              {t('filterClear')}
            </Button>
          }
        />
      ) : (
        <>
          <DeckSection id="decks-ready" title={t('sectionReady')} decks={ready} query={query} />
          <DeckSection id="decks-done" title={t('sectionDone')} decks={done} query={query} />
        </>
      )}
    </div>
  )
}
