// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { useT } from '@/i18n/useT'
import { activeIntlLocale } from '@/api'
import type { StudyCard } from '@/studyTypes'
import { formatInterval, secondsUntil } from './deckModel'
import type { StudyState } from './DeckParts'

/** Anki queues: 0 new, 1 and 3 learning, 2 review; negative ones are paused. */
export const cardState = (queue: number): StudyState | 'paused' =>
  queue < 0 ? 'paused' : queue === 0 ? 'new' : queue === 2 ? 'review' : 'learning'

/** One card of the laid out deck, front up, with where it stands. */
export function MiniCard({ card, onEdit }: { card: StudyCard; onEdit?: (card: StudyCard) => void }) {
  const { t } = useT('study')
  const edit = card.editable ? onEdit : undefined
  // Formatted or read-only cards cannot be edited as text, so a click shows their other side.
  const [turned, setTurned] = useState(false)
  const state = cardState(card.queue)
  const wait = secondsUntil(card.fsrs.due)
  const due =
    state === 'paused'
      ? t('cardPaused')
      : state === 'new'
        ? t('stateNew')
        : wait === 0
          ? t('cardDue')
          : t('cardDueIn', { interval: formatInterval(wait, t, activeIntlLocale()) })
  const front = card.editable?.front ?? card.front
  return (
    <li>
      <button
        type="button"
        className="mini-card"
        onClick={() => (edit ? edit(card) : setTurned((value) => !value))}
        aria-label={t(edit ? 'cardEditLabel' : 'cardTurnLabel', { front })}
        title={card.editable ? undefined : t('cardFormatted')}
      >
        <span className="mini-card-text">{turned ? card.back : front}</span>
        <span className="mini-card-due" data-state={state}>
          {due}
        </span>
      </button>
    </li>
  )
}
