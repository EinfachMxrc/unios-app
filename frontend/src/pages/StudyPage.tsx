// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { useApi } from '@/api'
import { Shell } from '@/components/Shell'
import { LearningTabs } from '@/components/LearningTabs'
import { LearningFocusBar, useLearningFocus } from '@/components/LearningFocusBar'
import { Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useHostOnline } from '@/hostAvailability'
import { useWritableHost } from '@/hooks/host'
import { flushReviews, pendingReviewCount } from '@/studyQueue'
import { useRuntimeVerified } from '@/lib/runtimeAccess'
import type { StudyStatus } from '@/studyTypes'
import { CardLibrary } from './study/CardLibrary'
import { CollectionPanel } from './study/CollectionPanel'
import { DeckGallery } from './study/DeckGallery'
import { NewDeckForm } from './study/NewDeckForm'
import { StudyStatsPanel } from './study/StudyStatsPanel'
import { DECKS_PATH, type DeckSummaries } from './study/deckModel'
import { refreshCardBrowsers } from './study/useCardEditor'
import { useStudyCollection } from './study/useStudyCollection'
import './StudyPage.css'
import './study/decks.css'

export function StudyPage() {
  const { t } = useT('study')
  const { t: learning } = useT('learning')
  const focus = useLearningFocus()
  const { data: status, loading, error } = useApi<StudyStatus>('/api/anki/study/status')
  const integrated = status?.mode === 'integrated'
  const { data: summaries } = useApi<DeckSummaries>(DECKS_PATH, { enabled: integrated })
  const online = useHostOnline()
  const runtimeVerified = useRuntimeVerified()
  const canWrite = useWritableHost()
  const collection = useStudyCollection({ onCardsChanged: refreshCardBrowsers })
  const { setErrorMessage } = collection
  const [pending, setPending] = useState(0)
  const [creating, setCreating] = useState(false)

  const syncPending = useCallback(async () => {
    const queued = await pendingReviewCount()
    setPending(queued)
    if (queued > 0 && online && runtimeVerified) {
      try {
        setPending(await flushReviews())
      } catch {
        setErrorMessage(t('reviewsSyncFailed'))
      }
    }
  }, [online, runtimeVerified, t, setErrorMessage])

  useEffect(() => {
    void syncPending()
  }, [syncPending])

  const deckNames = summaries?.decks.filter((deck) => deck.cards > 0).map((deck) => deck.name) ?? []

  return (
    <Shell
      title={focus.requested ? learning('focusCardsTitle') : t('pageTitle')}
      actions={
        integrated && !focus.requested ? (
          <div className="page-actions">
            <Link className="subtle-link" to="/study/cards">
              {t('manual.manageCards')}
            </Link>
            <Button disabled={!canWrite} onClick={() => setCreating(true)}>
              <Plus size={15} aria-hidden="true" />
              {t('newDeck')}
            </Button>
          </div>
        ) : undefined
      }
    >
      {focus.requested ? <LearningFocusBar focus={focus} /> : <LearningTabs />}
      {loading && !status ? (
        <Loading />
      ) : error && !status ? (
        <Failure message={error} />
      ) : (
        status && (
          <div className="study-page">
            {integrated && creating && <NewDeckForm onCancel={() => setCreating(false)} />}
            {integrated && <DeckGallery focus={focus} />}
            {!focus.requested && integrated && <CardLibrary deckNames={deckNames} />}
            {(!focus.requested || !integrated) && (
              <div className="study-page-manage">
                <CollectionPanel status={status} collection={collection} pending={pending} />
                {!focus.requested && integrated && <StudyStatsPanel />}
              </div>
            )}
            <p className="text-sm muted-text">
              {t('footerNote')}{' '}
              <Link to="/learning" className="study-footer-link">
                {t('footerLink')}
              </Link>
            </p>
          </div>
        )
      )}
    </Shell>
  )
}
