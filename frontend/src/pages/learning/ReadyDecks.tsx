// SPDX-License-Identifier: AGPL-3.0-or-later

import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { useApi } from '@/api'
import { DeckTile } from '../study/DeckTile'
import { DECKS_PATH, groupDecks, visibleDecks, type DeckSummaries } from '../study/deckModel'

const SHOWN = 3

/** The most urgent decks, so studying starts from the overview. */
export function ReadyDecks() {
  const { t } = useT('learning')
  const { data } = useApi<DeckSummaries>(DECKS_PATH)
  const ready = data ? groupDecks(visibleDecks(data.decks)).ready.slice(0, SHOWN) : []
  if (!ready.length) return null
  return (
    <section className="deck-section learning-ready" aria-labelledby="learning-ready-title">
      <div className="deck-section-head">
        <h2 id="learning-ready-title">{t('readyDecksTitle')}</h2>
        <Link className="subtle-link" to="/study">
          {t('readyDecksAll')}
        </Link>
      </div>
      <ul className="deck-grid">
        {ready.map((deck) => (
          <DeckTile key={deck.deck_id} deck={deck} />
        ))}
      </ul>
    </section>
  )
}
