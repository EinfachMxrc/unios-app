// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { type Grade } from 'ts-fsrs'
import { useT } from '@/i18n/useT'
import { activeIntlLocale, localDate, useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { Failure, Loading } from '@/components/State'
import { useHostOnline } from '@/hostAvailability'
import { sanitizeCardHtml } from '@/lib/sanitizeCardHtml'
import { waitForMotion } from '@/lib/motion'
import {
  flushReviews,
  pendingReviewCardIds,
  pendingReviewCount,
  queueReview,
  StudyUndoUnavailableError,
  undoReview,
  validPendingReview,
  type PendingReview,
} from '@/studyQueue'
import { useRuntimeVerified } from '@/lib/runtimeAccess'
import { useWorkspaceState } from '@/lib/workspaceState'
import { queryClient } from '@/offlineCache'
import { fetchFreshStudyDue } from '@/studyQueries'
import { ownCardSourceUrl, ownCardSourceTitle, isNoteCardSource } from '@/noteCardTypes'
import { LearningFocusBar, useLearningFocus } from '@/components/LearningFocusBar'
import { focusPath, focusQuery } from '@/lib/learningFocus'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { HostContext } from '@/hooks/host'
import {
  freezeStudySession,
  matchesStudyScope,
  studyCardInput,
  studyCountTotal,
  studyDuePath,
  validStudySession,
  type StudyDueResponse,
  type StudySessionSnapshot,
} from '@/studyTypes'
import { cardState } from './study/MiniCard'
import { RATINGS, SessionDone } from './study/SessionDone'
import { deckTitle, formatInterval } from './study/deckModel'
import './StudyPage.css'

const emptyIds: number[] = []
const noRatings: Record<string, number> = {}
const REMAINING_STATES = ['new', 'learning', 'review'] as const

export function StudySessionPage() {
  const { t } = useT('study')
  const { t: learning } = useT('learning')
  const { t: undoText } = useT('reviewUndo')
  const { t: noteText } = useT('noteCards')
  const focus = useLearningFocus()
  const host = useContext(HostContext)
  const readOnly = host !== null && host.mode !== 'host'
  const { deck = '' } = useParams()
  const focusAllowsDeck =
    !focus.requested || Boolean(focus.reference && focus.data?.card_scope.decks.some((item) => item.name === deck))
  const location = useLocation()
  const ratingLock = useRef(false)
  const mounted = useRef(true)
  const currentDeck = useRef(deck)
  useLayoutEffect(() => {
    currentDeck.current = deck
  }, [deck])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const {
    data: status,
    error: statusError,
    loading: statusLoading,
    reload: reloadStatus,
  } = useApi<{ mode: string }>('/api/anki/study/status')
  const duePath = studyDuePath(deck)
  const {
    data: due,
    error: dueError,
    loading: dueLoading,
  } = useApi<StudyDueResponse>(duePath, { enabled: status?.mode === 'integrated' && focusAllowsDeck })
  const online = useHostOnline()
  const runtimeVerified = useRuntimeVerified()
  const [session, setSession] = useWorkspaceState<StudySessionSnapshot | null>(`study:${deck}:session`, null, {
    persist: false,
    valid: validStudySession,
  })
  const [answeredIds, setAnsweredIds] = useWorkspaceState(`study:${deck}:answered`, emptyIds, { persist: false })
  const [shown, setShown] = useWorkspaceState(`study:${deck}:shown`, false, { persist: false })
  const [ratings, setRatings] = useWorkspaceState(`study:${deck}:ratings`, noRatings, { persist: false })
  const [lastReview, setLastReview] = useWorkspaceState<PendingReview | null>(`study:${deck}:last-review`, null, {
    persist: false,
    valid: validPendingReview,
  })
  const [undoMessage, setUndoMessage] = useState('')
  const [switching, setSwitching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const [initializationError, setInitializationError] = useState<{ deck: string; message: string } | null>(null)
  const [initializationAttempt, setInitializationAttempt] = useState(0)
  const cachedDue = online ? null : due

  // Freeze only after durable pending reviews are known. A cached online queue can
  // still contain cards whose server acknowledgement arrived before this reload.
  useEffect(() => {
    if (status?.mode !== 'integrated' || !focusAllowsDeck || session?.deck === deck) return
    let active = true
    const initialize = async () => {
      try {
        if (online && runtimeVerified) {
          try {
            await flushReviews()
          } catch {
            if (active) setErrorMessage(t('reviewsPendingUpload'))
          }
        }
        // An obsolete effect must not cancel a newer initializer's fetch after replay.
        if (!active) return
        const fresh = online ? await fetchFreshStudyDue(queryClient, deck, () => active) : cachedDue
        if (!fresh) return
        const snapshot = freezeStudySession(deck, fresh)
        if (!snapshot) throw new Error(t('scopeMismatch'))
        const [pendingIds, pendingTotal] = await Promise.all([pendingReviewCardIds(), pendingReviewCount()])
        if (!active) return
        const pendingSet = new Set(pendingIds)
        setAnsweredIds(snapshot.cards.filter((card) => pendingSet.has(card.id)).map((card) => card.id))
        setPending(pendingTotal)
        setShown(false)
        setRatings(noRatings)
        setSession(snapshot)
        setInitializationError(null)
      } catch (cause) {
        if (active) setInitializationError({ deck, message: extractApiErrorMessage(cause) })
      }
    }
    void initialize()
    return () => {
      active = false
    }
  }, [
    deck,
    duePath,
    cachedDue,
    online,
    runtimeVerified,
    status?.mode,
    focusAllowsDeck,
    session?.deck,
    initializationAttempt,
    setSession,
    setAnsweredIds,
    setShown,
    setRatings,
    t,
  ])

  useEffect(() => {
    if (session?.deck !== deck) return
    let active = true
    const sync = async () => {
      const count = await pendingReviewCount()
      if (active) setPending(count)
      if (online && runtimeVerified) {
        try {
          const remaining = await flushReviews()
          if (active) setPending(remaining)
        } catch {
          if (active) setErrorMessage(t('reviewsPendingUpload'))
        }
      }
    }
    void sync()
    return () => {
      active = false
    }
  }, [deck, session?.deck, online, runtimeVerified, t])

  const cards = session?.deck === deck ? session.cards : []
  const current = cards.find((card) => !answeredIds.includes(card.id))
  const completed = cards.length - cards.filter((card) => !answeredIds.includes(card.id)).length

  const rate = useCallback(
    async (rating: Grade) => {
      if (!current || ratingLock.current || !focusAllowsDeck || readOnly) return
      ratingLock.current = true
      setBusy(true)
      setErrorMessage('')
      try {
        const result = await queueReview(current.id, rating, studyCardInput(current.fsrs), session?.scope?.deck_id)
        setLastReview(result.review ?? null)
        setUndoMessage('')
        setPending(result.pending)
        setSwitching(true)
        await waitForMotion(120)
        setAnsweredIds((ids) => [...ids, current.id])
        setRatings((given) => ({ ...given, [current.id]: rating }))
        setShown(false)
        setSwitching(false)
        if (online && runtimeVerified) {
          try {
            void flushReviews()
              .then((remaining) => {
                if (mounted.current) setPending(remaining)
              })
              .catch(() => {
                if (mounted.current) setErrorMessage(t('reviewSavedRetryLater'))
              })
          } catch {
            setErrorMessage(t('reviewSavedRetryLater'))
          }
        }
      } catch {
        setSwitching(false)
        setErrorMessage(t('ratingSaveFailed'))
      } finally {
        ratingLock.current = false
        if (mounted.current) setBusy(false)
      }
    },
    [
      current,
      session?.scope?.deck_id,
      online,
      runtimeVerified,
      focusAllowsDeck,
      readOnly,
      t,
      setAnsweredIds,
      setShown,
      setLastReview,
      setRatings,
    ],
  )

  const undoLast = useCallback(async () => {
    if (!lastReview || ratingLock.current || !focusAllowsDeck || readOnly) return
    ratingLock.current = true
    setBusy(true)
    setErrorMessage('')
    const selected = lastReview
    const selectedDeck = deck
    try {
      const result = await undoReview(selected)
      if (!mounted.current || currentDeck.current !== selectedDeck) return
      setPending(result.pending)
      if (result.card)
        setSession((snapshot) =>
          snapshot?.deck === selectedDeck
            ? { ...snapshot, cards: snapshot.cards.map((card) => (card.id === selected.card_id ? result.card! : card)) }
            : snapshot,
        )
      setAnsweredIds((ids) => ids.filter((id) => id !== selected.card_id))
      setRatings((given) => Object.fromEntries(Object.entries(given).filter(([id]) => id !== `${selected.card_id}`)))
      setShown(true)
      setLastReview(null)
      setUndoMessage(undoText('undone'))
    } catch (cause) {
      if (mounted.current && currentDeck.current === selectedDeck) {
        try {
          setPending(await pendingReviewCount())
        } catch {
          /* Preserve the original failure if local storage is unavailable. */
        }
        if (cause instanceof StudyUndoUnavailableError) setLastReview(null)
        setErrorMessage(undoText('failed', { reason: extractApiErrorMessage(cause) }))
      }
    } finally {
      ratingLock.current = false
      if (mounted.current) setBusy(false)
    }
  }, [
    deck,
    lastReview,
    focusAllowsDeck,
    readOnly,
    setAnsweredIds,
    setLastReview,
    setRatings,
    setSession,
    setShown,
    undoText,
  ])

  async function restartSession() {
    if (ratingLock.current || !online || !focusAllowsDeck) return
    ratingLock.current = true
    setBusy(true)
    setErrorMessage('')
    const isCurrent = () => mounted.current && currentDeck.current === deck
    try {
      // A fresh server queue is only meaningful once this device's reviews were acknowledged.
      const queued = await pendingReviewCount()
      if (!isCurrent()) return
      const remaining = queued && runtimeVerified ? await flushReviews() : queued
      if (!isCurrent()) return
      setPending(remaining)
      if (remaining > 0) {
        setErrorMessage(t('restartNeedsUpload'))
        return
      }
      const fresh = await fetchFreshStudyDue(queryClient, deck, isCurrent)
      if (!fresh) return
      const snapshot = freezeStudySession(deck, fresh)
      if (!snapshot) throw new Error(t('scopeMismatch'))
      const [pendingIds, pendingTotal] = await Promise.all([pendingReviewCardIds(), pendingReviewCount()])
      if (!isCurrent()) return
      const pendingSet = new Set(pendingIds)
      setSession(snapshot)
      setAnsweredIds(snapshot.cards.filter((card) => pendingSet.has(card.id)).map((card) => card.id))
      setPending(pendingTotal)
      setShown(false)
      setRatings(noRatings)
      setLastReview(null)
      setUndoMessage('')
    } catch {
      if (isCurrent()) setErrorMessage(t('restartFailed'))
    } finally {
      ratingLock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || busy) return
      const target = event.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return
      if (event.key.toLowerCase() === 'z' && lastReview) {
        event.preventDefault()
        void undoLast()
        return
      }
      if (!current) return
      if (
        !shown &&
        (event.code === 'Space' || event.key === 'Enter') &&
        !target.closest('a, button, summary, [role="button"]')
      ) {
        event.preventDefault()
        setShown(true)
      } else if (shown && /^[1-4]$/.test(event.key)) {
        event.preventDefault()
        void rate(Number(event.key) as Grade)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, current, rate, shown, setShown, lastReview, undoLast])

  const activeSession = session?.deck === deck ? session : null
  const offlineMissing = !online && status?.mode === 'integrated' && !activeSession && !due
  const initialError = !activeSession && initializationError?.deck === deck ? initializationError.message : null
  const focusPending = focus.requested && focus.reference && !focus.data && !focus.error
  const focusError =
    focus.requested && (!focus.reference || focus.error)
      ? learning('focusContextUnavailable')
      : focus.data && !focusAllowsDeck
        ? learning('focusScopeMismatch')
        : null
  const loading =
    Boolean(focusPending) ||
    (statusLoading && !status) ||
    (!focusError &&
      focusAllowsDeck &&
      !offlineMissing &&
      !initialError &&
      status?.mode === 'integrated' &&
      !activeSession &&
      (online || dueLoading || (due && matchesStudyScope(deck, due))))
  const error =
    focusError ||
    statusError ||
    initialError ||
    (!activeSession && !offlineMissing ? dueError : null) ||
    (!activeSession && due && !matchesStudyScope(deck, due) ? t('scopeMismatch') : null)
  const planned = activeSession ? studyCountTotal(activeSession.counts) : 0
  const sourceHref =
    current?.source &&
    (!isNoteCardSource(current.source) && focus.reference && focus.data?.course_id === current.source.course_id
      ? focusPath(focus.reference, { mode: 'source', version: current.source.version_id, page: current.source.page })
      : ownCardSourceUrl(current.source))
  const decksHref = `/study${focus.reference ? `?${focusQuery(focus.reference)}` : ''}`
  const remaining = cards.filter((card) => !answeredIds.includes(card.id))
  const currentState = current ? cardState(current.queue) : null
  const stateLabels = { new: t('stateNew'), learning: t('stateLearning'), review: t('stateReview') }
  const doneTitle = cards.length
    ? t('sessionDoneTitle')
    : planned > 0
      ? t('noCardsAvailableText')
      : t('deckNothingDueTitle')
  const doneText =
    !cards.length && planned > 0
      ? t('learningCardsWaitingText')
      : activeSession?.has_more
        ? t('moreCardsAvailableText')
        : t('nextReviewsScheduled')

  return (
    <main className="study-session" data-workspace-key={location.key}>
      <div className="study-session-shell">
        <header className="study-session-header">
          <Link className="study-session-back" to={decksHref}>
            <ArrowLeft size={18} aria-hidden="true" /> {t('allDecksLink')}
          </Link>
          <h1>{deckTitle(deck)}</h1>
          <div className="study-session-tools">
            {lastReview && (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy || readOnly}
                onClick={() => void undoLast()}
                aria-label={undoText('undo')}
                title={undoText('undoHint')}
              >
                <Undo2 size={16} aria-hidden="true" /> <span>{t('undoShort')}</span> <kbd>Z</kbd>
              </Button>
            )}
          </div>
        </header>
        {cards.length > 0 && (
          <progress
            className="study-session-progress"
            value={completed}
            max={cards.length}
            aria-label={t('progressAria')}
          />
        )}
        <LearningFocusBar focus={focus} />
        {loading ? (
          <Loading />
        ) : error ? (
          <Failure
            message={error}
            retry={() => {
              setInitializationError(null)
              setInitializationAttempt((attempt) => attempt + 1)
              reloadStatus()
              if (focus.requested) focus.reload()
            }}
          />
        ) : offlineMissing ? (
          <div className="study-session-done">
            <h2>{t('offlineDeckMissingTitle')}</h2>
            <p className="muted-text">{t('offlineDeckMissingText')}</p>
            <Button asChild>
              <Link to="/system">{t('openConnection')}</Link>
            </Button>
          </div>
        ) : status?.mode !== 'integrated' ? (
          <div className="study-session-done">
            <h2>{t('integratedNotEnabledTitle')}</h2>
            <Button asChild>
              <Link to="/study">{t('openFlashcardsLink')}</Link>
            </Button>
          </div>
        ) : (
          <div className="study-session-main">
            {readOnly && (
              <p role="status" className="study-session-note">
                {t('standbySessionReadOnly')}
              </p>
            )}
            <div className="study-session-status">
              <p aria-live="polite">
                {cards.length > 0 && t('sessionProgressText', { completed, total: cards.length, count: cards.length })}
              </p>
              {current && (
                <ul className="study-session-remaining" aria-label={t('remainingAria')}>
                  {REMAINING_STATES.map((state) => (
                    <li key={state} data-state={state} aria-current={currentState === state || undefined}>
                      <strong>{remaining.filter((card) => cardState(card.queue) === state).length}</strong>
                      <span>{stateLabels[state]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {current ? (
              <div key={current.id} className={`study-card-flow study-session-flow ${switching ? 'is-leaving' : ''}`}>
                {/* Clicking turns the card; the button and the space bar are the keyboard way. */}
                <article
                  className="study-session-card"
                  aria-label={t('flashcardAria')}
                  data-shown={shown || undefined}
                  onClick={(event) => {
                    if (!shown && !(event.target as HTMLElement).closest('a, button, summary')) setShown(true)
                  }}
                >
                  <div
                    key={shown ? 'back' : 'front'}
                    className={shown ? 'study-session-answer' : 'study-session-question'}
                  >
                    <div className="study-session-card-label">{t(shown ? 'answerLabel' : 'questionLabel')}</div>
                    <div
                      className="study-session-card-content"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeCardHtml(shown ? current.back_html : current.front_html),
                      }}
                    />
                  </div>
                  {current.source && sourceHref && (
                    <Link className="study-session-source" to={sourceHref}>
                      {t('manual.openSource')} · {ownCardSourceTitle(current.source)} ·{' '}
                      {isNoteCardSource(current.source)
                        ? noteText('sourcePosition', { revision: current.source.revision })
                        : t('manual.sourcePosition', { version: current.source.version, page: current.source.page })}
                    </Link>
                  )}
                </article>
                {shown ? (
                  <div className="study-session-actions" role="group" aria-label={t('rateAnswerAria')}>
                    {RATINGS.map(({ rating, label, tone, interval }) => (
                      <Button
                        key={rating}
                        variant="outline"
                        data-tone={tone}
                        disabled={busy || readOnly}
                        onClick={() => void rate(rating as Grade)}
                      >
                        <span>
                          <kbd>{rating}</kbd> · {t(label)}
                        </span>
                        {current.intervals && (
                          <small>{formatInterval(current.intervals[interval], t, activeIntlLocale())}</small>
                        )}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <Button className="study-session-reveal" onClick={() => setShown(true)}>
                    {t('showAnswer')} <span className="study-session-shortcut">{t('spacebarHint')}</span>
                  </Button>
                )}
              </div>
            ) : (
              <SessionDone
                deck={deck}
                title={doneTitle}
                text={doneText}
                ratings={ratings}
                online={online}
                focused={focus.requested}
                decksHref={decksHref}
                canRestart={!busy && online && pending === 0}
                restartHint={pending > 0 ? t('restartNeedsUpload') : null}
                onRestart={() => void restartSession()}
              />
            )}
            {errorMessage && (
              <p className="study-session-note" role="alert">
                {errorMessage}
              </p>
            )}
            {undoMessage && (
              <p className="study-session-note" role="status">
                {undoMessage}
              </p>
            )}
            {!online && <p className="study-session-note">{t('offlineNotice')}</p>}
            {pending > 0 && <p className="study-session-note">{t('pendingReviewsUpload', { count: pending })}</p>}
            {activeSession && (
              <details className="study-session-about">
                <summary>{t('sessionSnapshotText', { date: localDate(activeSession.generated_at) })}</summary>
                <p>{t('countsSummary', activeSession.counts)}</p>
                <p>{t('sessionScopeText')}</p>
              </details>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
