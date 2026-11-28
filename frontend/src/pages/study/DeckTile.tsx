// SPDX-License-Identifier: AGPL-3.0-or-later

import { PencilLine, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { activeIntlLocale } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { courseHue } from '@/lib/courseHue'
import { studyCountTotal } from '@/studyTypes'
import { DeckCounts, ExamLine } from './DeckParts'
import {
  deckHref,
  deckLeaf,
  deckParents,
  deckTitle,
  formatInterval,
  secondsUntil,
  sessionHref,
  type DeckSummary,
} from './deckModel'

/**
 * One deck as a pile on the desk: what waits, which exam it serves, and the
 * one action that fits. Inside a learning focus only studying is offered.
 */
export function DeckTile({ deck, focusQuery = '' }: { deck: DeckSummary; focusQuery?: string }) {
  const { t } = useT('study')
  const waiting = studyCountTotal(deck.counts)
  const name = deckTitle(deck.name)
  const parents = deckParents(deck.name)
  const rest = !deck.scope_cards
    ? t('deckEmpty')
    : deck.next_due
      ? t('deckNextIn', { interval: formatInterval(secondsUntil(deck.next_due), t, activeIntlLocale()) })
      : t('deckNothingScheduled')
  return (
    <li className="deck-tile" data-hue={deck.course ? courseHue(deck.course.id) : undefined}>
      <div className="deck-tile-top">
        {deck.course && deck.course.name !== deckLeaf(deck.name) && (
          <CourseChip id={deck.course.id} name={deck.course.name} />
        )}
        <span className="deck-tile-total">{t('deckCardCount', { count: deck.scope_cards })}</span>
      </div>
      <h3>
        {focusQuery ? (
          <span>{deckLeaf(deck.name)}</span>
        ) : (
          <Link className="deck-tile-open" to={deckHref(deck.name)} aria-label={t('deckOpen', { name })}>
            {deckLeaf(deck.name)}
          </Link>
        )}
      </h3>
      {parents && <p className="deck-tile-path">{parents}</p>}
      {deck.exam && <ExamLine exam={deck.exam} />}
      <DeckCounts counts={deck.counts} />
      <div className="deck-tile-action">
        {waiting > 0 ? (
          <Link
            className="study-deck-link deck-start"
            to={sessionHref(deck.name, focusQuery)}
            aria-label={t('deckStartLabel', { name, count: waiting })}
          >
            <Play size={14} aria-hidden="true" />
            {t('deckStart', { count: waiting })}
          </Link>
        ) : focusQuery ? (
          <Link className="study-deck-link deck-quiet" to={sessionHref(deck.name, focusQuery)}>
            {t('deckView', { name })}
          </Link>
        ) : !deck.scope_cards ? (
          <Link className="deck-quiet" to={`${deckHref(deck.name)}?write=1`}>
            <PencilLine size={14} aria-hidden="true" />
            {t('writeCards')}
          </Link>
        ) : (
          <span className="deck-rest">{rest}</span>
        )}
      </div>
    </li>
  )
}
