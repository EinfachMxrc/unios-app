// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Layers, PencilLine, Play } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { activeIntlLocale, useApi } from '@/api'
import { Shell } from '@/components/Shell'
import { LearningTabs } from '@/components/LearningTabs'
import { CourseChip } from '@/components/CourseChip'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { courseHue } from '@/lib/courseHue'
import { studyCountTotal, type StudyCard, type StudyStatus } from '@/studyTypes'
import { CardWriter } from './study/CardWriter'
import { DeckCounts, ExamLine } from './study/DeckParts'
import { MiniCard } from './study/MiniCard'
import {
  DECKS_PATH,
  cardsPath,
  deckHref,
  deckLeaf,
  deckSearch,
  deckTitle,
  formatInterval,
  isSubdeck,
  secondsUntil,
  sessionHref,
  type DeckSummaries,
  type DeckSummary,
} from './study/deckModel'
import './study/decks.css'

const RESULT_LIMIT = 200

/** Keys typed into fields, dialogs or with modifiers never trigger page shortcuts. */
function isShortcut(event: KeyboardEvent) {
  const target = event.target instanceof Element ? event.target : null
  return !(
    event.defaultPrevented ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    target?.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]') ||
    document.querySelector('[role="dialog"]')
  )
}

function DeckHero({ deck, onWrite }: { deck: DeckSummary; onWrite: () => void }) {
  const { t } = useT('study')
  const canWrite = useWritableHost()
  const waiting = studyCountTotal(deck.counts)
  const notes = [
    !waiting && deck.next_due
      ? t('deckNextCard', { interval: formatInterval(secondsUntil(deck.next_due), t, activeIntlLocale()) })
      : null,
    deck.reviewed_today ? t('deckReviewedToday', { count: deck.reviewed_today }) : null,
  ].filter(Boolean)
  return (
    <section
      className="deck-hero"
      data-hue={deck.course ? courseHue(deck.course.id) : undefined}
      aria-label={t('deckHeroLabel')}
    >
      <div className="deck-hero-meta">
        {deck.course && <CourseChip id={deck.course.id} name={deck.course.name} link />}
        <span>{t('deckCardCount', { count: deck.scope_cards })}</span>
        {deck.exam && <ExamLine exam={deck.exam} />}
      </div>
      <DeckCounts counts={deck.counts} large />
      {notes.length > 0 && <p className="deck-hero-note">{notes.join(' · ')}</p>}
      <div className="deck-hero-actions">
        {waiting > 0 ? (
          <Button asChild size="lg">
            <Link to={sessionHref(deck.name)}>
              <Play size={15} aria-hidden="true" />
              {t('deckStart', { count: waiting })} <kbd>L</kbd>
            </Link>
          </Button>
        ) : (
          <Button size="lg" disabled>
            {t('deckNothingToLearn')}
          </Button>
        )}
        <Button size="lg" variant="outline" disabled={!canWrite || deck.filtered} onClick={onWrite}>
          <PencilLine size={15} aria-hidden="true" />
          {t('writeCards')} <kbd>C</kbd>
        </Button>
      </div>
    </section>
  )
}

function DeckContent({ deck, decks }: { deck: DeckSummary; decks: DeckSummary[] }) {
  const { t } = useT('study')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const canWrite = useWritableHost()
  const [editing, setEditing] = useState<StudyCard | null>(null)
  const writing = params.get('write') === '1' && !deck.filtered
  const { data, error, loading, reload } = useApi<{ cards: StudyCard[] }>(cardsPath(deckSearch(deck.name)))
  const children = decks.filter(
    (other) => isSubdeck(other.name, deck.name) && !other.name.slice(deck.name.length + 2).includes('::'),
  )

  function setWriting(value: boolean) {
    setEditing(null)
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('write', '1')
        else next.delete('write')
        return next
      },
      { replace: true },
    )
  }

  const idle = !writing && !editing
  const startable = studyCountTotal(deck.counts) > 0
  const writable = canWrite && !deck.filtered
  useEffect(() => {
    if (!idle) return
    function onKey(event: KeyboardEvent) {
      if (!isShortcut(event)) return
      const key = event.key.toLowerCase()
      if (key === 'c' && writable) {
        event.preventDefault()
        setParams(
          (current) => {
            const next = new URLSearchParams(current)
            next.set('write', '1')
            return next
          },
          { replace: true },
        )
      } else if (key === 'l' && startable) {
        event.preventDefault()
        navigate(sessionHref(deck.name))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [idle, writable, startable, deck.name, navigate, setParams])

  if (writing || editing)
    return (
      <CardWriter
        key={editing?.id ?? 'new'}
        deckId={deck.deck_id}
        editing={editing}
        onClose={() => (editing ? setEditing(null) : setWriting(false))}
      />
    )

  return (
    <>
      <DeckHero deck={deck} onWrite={() => setWriting(true)} />
      {children.length > 0 && (
        <nav className="deck-children" aria-label={t('subdecks')}>
          {children.map((child) => (
            <Link key={child.deck_id} to={deckHref(child.name)}>
              <span>{deckLeaf(child.name)}</span>
              <strong>{studyCountTotal(child.counts)}</strong>
            </Link>
          ))}
        </nav>
      )}
      <section className="deck-cards" aria-labelledby="deck-cards-title">
        <div className="deck-section-head">
          <h2 id="deck-cards-title">{t('deckCardsTitle')}</h2>
          {data && <span aria-hidden="true">{data.cards.length}</span>}
        </div>
        {loading && !data ? (
          <Loading variant="rows" />
        ) : error && !data ? (
          <Failure message={error} retry={reload} />
        ) : data?.cards.length ? (
          <>
            {data.cards.length >= RESULT_LIMIT && <p className="muted-text">{t('cardSearchLimitHint')}</p>}
            <ul className="mini-card-grid">
              {data.cards.map((card) => (
                <MiniCard key={card.id} card={card} onEdit={canWrite ? setEditing : undefined} />
              ))}
            </ul>
          </>
        ) : (
          <Empty
            icon={Layers}
            title={t('deckCardsEmptyTitle')}
            text={t('deckCardsEmptyText')}
            action={
              <Button disabled={!canWrite || deck.filtered} onClick={() => setWriting(true)}>
                {t('deckWriteFirst')}
              </Button>
            }
          />
        )}
      </section>
    </>
  )
}

export function DeckPage() {
  const { t } = useT('study')
  const { deck: name = '' } = useParams()
  const { data: status, error: statusError, loading: statusLoading } = useApi<StudyStatus>('/api/anki/study/status')
  const { data, error, loading, reload } = useApi<DeckSummaries>(DECKS_PATH, {
    enabled: status?.mode === 'integrated',
  })
  const deck = data?.decks.find((item) => item.name === name)
  return (
    <Shell title={deckTitle(name)}>
      <LearningTabs />
      <Link className="deck-back" to="/study">
        <ArrowLeft size={15} aria-hidden="true" />
        {t('allDecksLink')}
      </Link>
      {statusError || (error && !data) ? (
        <Failure message={statusError ?? error ?? ''} retry={reload} />
      ) : (statusLoading && !status) || (status?.mode === 'integrated' && loading && !data) ? (
        <Loading variant="rows" />
      ) : deck && data ? (
        <div className="deck-page">
          <DeckContent key={deck.deck_id} deck={deck} decks={data.decks} />
        </div>
      ) : (
        <Empty
          icon={Layers}
          title={t(status?.mode === 'integrated' ? 'deckMissingTitle' : 'integratedNotEnabledTitle')}
          text={t('deckMissingText')}
          action={
            <Button asChild>
              <Link to="/study">{t('openFlashcardsLink')}</Link>
            </Button>
          }
        />
      )}
    </Shell>
  )
}
