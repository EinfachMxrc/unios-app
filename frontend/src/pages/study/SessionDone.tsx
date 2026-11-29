// SPDX-License-Identifier: AGPL-3.0-or-later

import { Check, Hourglass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { activeIntlLocale, useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { DECKS_PATH, deckHref, formatInterval, secondsUntil, type DeckSummaries } from './deckModel'

export const RATINGS = [
  { rating: 1, label: 'ratingAgain', tone: 'again', interval: 'again' },
  { rating: 2, label: 'ratingHard', tone: 'hard', interval: 'hard' },
  { rating: 3, label: 'ratingGood', tone: 'good', interval: 'good' },
  { rating: 4, label: 'ratingEasy', tone: 'easy', interval: 'easy' },
] as const

/**
 * The end of a session: what was rated and when the deck comes back. `title`
 * and `text` already say why no card is left.
 */
export function SessionDone({
  deck,
  title,
  text,
  ratings,
  online,
  focused,
  decksHref,
  canRestart,
  restartHint,
  onRestart,
}: {
  deck: string
  title: string
  text: string
  /** Ratings given on this device in this session, keyed by card. */
  ratings: Record<string, number>
  online: boolean
  focused: boolean
  decksHref: string
  canRestart: boolean
  restartHint: string | null
  onRestart: () => void
}) {
  const { t } = useT('study')
  const { data } = useApi<DeckSummaries>(DECKS_PATH, { enabled: online })
  const next = data?.decks.find((item) => item.name === deck)?.next_due
  const given = Object.values(ratings)
  return (
    <div className="study-session-done study-card-flow">
      <span className="study-done-icon" data-complete={given.length > 0 || undefined} aria-hidden="true">
        {given.length > 0 ? <Check size={26} /> : <Hourglass size={24} />}
      </span>
      <h2>{title}</h2>
      <p className="muted-text">{text}</p>
      {given.length > 0 && (
        <>
          <p className="study-done-total">{t('doneRated', { count: given.length })}</p>
          <ul className="study-done-ratings" aria-label={t('doneByRating')}>
            {RATINGS.map(({ rating, label, tone }) => (
              <li key={rating} data-tone={tone}>
                <strong>{given.filter((value) => value === rating).length}</strong>
                <span>{t(label)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {next && (
        <p className="muted-text">
          {t('deckNextCard', { interval: formatInterval(secondsUntil(next), t, activeIntlLocale()) })}
        </p>
      )}
      <div className="study-done-actions">
        {!focused && (
          <Button asChild>
            <Link to={deckHref(deck)}>{t('doneToDeck')}</Link>
          </Button>
        )}
        <Button asChild variant={focused ? 'default' : 'outline'}>
          <Link to={decksHref}>{t('backToDecksButton')}</Link>
        </Button>
        <Button variant="ghost" disabled={!canRestart} onClick={onRestart}>
          {t('startAnotherSession')}
        </Button>
      </div>
      {restartHint && <p className="muted-text">{restartHint}</p>}
    </div>
  )
}
