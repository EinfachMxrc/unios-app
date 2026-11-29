// SPDX-License-Identifier: AGPL-3.0-or-later

import { BookOpenCheck, Download } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useWritableHost } from '@/hooks/host'
import type { StudyStatus } from '@/studyTypes'
import type { useStudyCollection } from './useStudyCollection'

/** Setting up the collection, taking over approved cards and exchanging with Anki Desktop. */
export function CollectionPanel({
  status,
  collection,
  pending,
}: {
  status: StudyStatus
  collection: ReturnType<typeof useStudyCollection>
  pending: number
}) {
  const { t } = useT('study')
  const canWrite = useWritableHost()
  const { busy, message, errorMessage, file, setFile, preview, setPreview, lastPackage } = collection
  return (
    <Panel
      title={status.mode === 'integrated' ? t('manageCardsTitle') : t('setupCardsTitle')}
      action={<BookOpenCheck size={20} />}
    >
      <p className="muted-text mb-3">
        {t('cardsSummary', { cards: status.cards, reviews: status.reviews, due: status.due })}
      </p>
      {status.mode === 'external' ? (
        <div className="grid gap-3">
          <p>{t('externalIntro')}</p>
          <Button
            className="study-start-button"
            disabled={!canWrite || busy}
            onClick={() => void collection.startEmpty()}
          >
            {t('startWithoutExisting')}
          </Button>
          {!canWrite && <p className="muted-text text-sm">{t('setupUnavailable')}</p>}
          <details className="study-import">
            <summary>{t('importExistingSummary')}</summary>
            <div className="grid gap-3 pt-3">
              <p className="muted-text">{t('importExistingIntro')}</p>
              <Input
                aria-label={t('choosePackageAria')}
                type="file"
                accept=".apkg"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null)
                  setPreview(null)
                }}
              />
              {file && (
                <p className="muted-text">
                  {t('selectedFile', { name: file.name, size: Math.ceil(file.size / 1024) })}
                </p>
              )}
              <Button
                variant="outline"
                disabled={!canWrite || !file || busy}
                onClick={() => void collection.previewFile()}
              >
                {t('checkPackage')}
              </Button>
              {preview && (
                <p role="status">
                  {t('previewSummary', { notes: preview.notes, cards: preview.cards, reviews: preview.reviews })}
                </p>
              )}
              <Button disabled={!canWrite || !preview || busy} onClick={() => void collection.activate()}>
                {t('adoptCards')}
              </Button>
            </div>
          </details>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!canWrite || busy} onClick={() => void collection.transferApproved()}>
            {t('transferApproved')}
          </Button>
          <details className="study-import">
            <summary>{t('ankiDesktopSummary')}</summary>
            <div className="flex flex-wrap gap-2 pt-3">
              <Button variant="outline" disabled={!canWrite || busy} onClick={() => void collection.exportCards()}>
                {t('exportPackage')}
              </Button>
              <Button
                variant="outline"
                disabled={!canWrite || busy || pending > 0}
                onClick={() => void collection.switchToExternal()}
              >
                {t('switchToExternal')}
              </Button>
            </div>
          </details>
        </div>
      )}
      {lastPackage && (
        <p className="mt-3">
          <a href={`/api/anki/study/packages/${lastPackage}`} className="underline" download>
            <Download size={16} className="inline" /> {t('downloadPackage', { name: lastPackage })}
          </a>
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm">
          {message}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </Panel>
  )
}
