// SPDX-License-Identifier: AGPL-3.0-or-later
import { PinButton } from '@/components/PinButton'

import { useState } from 'react'
import { localDate, request, useApi } from '@/api'
import { EntityProperties } from '@/components/EntityProperties'
import { LinkedItems } from '@/components/LinkedItems'
import { Failure, Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import type { TypedT } from '@/i18n/useT'
import { ProofImageButton } from './ProofImageButton'

type PrimussStatus = {
  configured: boolean
  session_available: boolean
  missing_fields: string[]
  alias_map_available: boolean
  sync_available: boolean
  grades_sync_available: boolean
}
type GradeSyncReport = { created: number; updated: number; unchanged: number; skipped: number; warnings: string[] }
type SavedExam = {
  id: number
  title: string
  exam_at: string | null
  registration: string
  checked_at: string
  proof_id: string | null
}
type PrimussPreview = {
  exams: {
    title: string
    exam_at: string | null
    registration: 'registered' | 'unregistered' | 'unclear'
    registration_text: string | null
    registration_deadline: string | null
  }[]
  grades: { title: string; value: string | null; ects: string | null; status: string | null }[]
  warnings: string[]
  proof_id: string | null
  proof_at: string | null
  saved: boolean
}
function registrationLabel(t: TypedT<'grades'>, registration: 'registered' | 'unregistered' | 'unclear' | string) {
  if (registration === 'registered') return t('registeredLabel')
  if (registration === 'unregistered') return t('unregisteredLabel')
  return t('unclearLabel')
}

/** Reading PRIMUSS after a manual login: a preview, saved registrations and the grade sync. */
export function PrimussPanel({ onGradesSynced }: { onGradesSynced: () => void }) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const { data: primussStatus } = useApi<PrimussStatus>('/api/primuss/status')
  const { data: savedExams, reload: reloadExams } = useApi<SavedExam[]>('/api/primuss/exams')
  const [primussPreview, setPrimussPreview] = useState<PrimussPreview | null>(null)
  const [primussBusy, setPrimussBusy] = useState(false)
  const [primussError, setPrimussError] = useState('')
  const [gradeSyncBusy, setGradeSyncBusy] = useState(false)
  const [gradeSyncReport, setGradeSyncReport] = useState<GradeSyncReport | null>(null)

  async function previewPrimuss() {
    setPrimussBusy(true)
    setPrimussError('')
    setPrimussPreview(null)
    try {
      const result = await request<PrimussPreview>(
        primussStatus?.sync_available ? '/api/primuss/recheck' : '/api/primuss/preview',
        { method: 'POST' },
      )
      setPrimussPreview(result)
      if (result.saved) reloadExams()
    } catch (cause) {
      setPrimussError(extractApiErrorMessage(cause))
    } finally {
      setPrimussBusy(false)
    }
  }

  async function syncPrimussGrades() {
    setGradeSyncBusy(true)
    setPrimussError('')
    setGradeSyncReport(null)
    try {
      const result = await request<GradeSyncReport>('/api/primuss/grades/sync', { method: 'POST' })
      setGradeSyncReport(result)
      onGradesSynced()
    } catch (cause) {
      setPrimussError(extractApiErrorMessage(cause))
    } finally {
      setGradeSyncBusy(false)
    }
  }

  return (
    <Panel title={t('primussPanelTitle')}>
      <p className="muted-text">{t('primussIntro')}</p>
      {!primussStatus?.configured && !primussStatus?.grades_sync_available && (
        <p className="muted-text">
          {primussStatus?.alias_map_available === false ? t('missingAliasMapText') : t('unverifiedStructureText')}
        </p>
      )}
      {primussStatus?.configured && !primussStatus.session_available && (
        <p className="muted-text">{t('needsLoginText')}</p>
      )}
      <div className="grades-actions grades-portal-actions">
        <Button
          variant="outline"
          disabled={!canWrite || !primussStatus?.configured || !primussStatus.session_available || primussBusy}
          onClick={() => void previewPrimuss()}
        >
          {primussBusy
            ? t('checkingPrimussButton')
            : primussStatus?.sync_available
              ? t('checkAndSaveButton')
              : t('readPrimussButton')}
        </Button>
        <Button
          variant="outline"
          disabled={
            !canWrite || !primussStatus?.grades_sync_available || !primussStatus.session_available || gradeSyncBusy
          }
          onClick={() => void syncPrimussGrades()}
        >
          {gradeSyncBusy ? t('syncingGradesButton') : t('syncGradesButton')}
        </Button>
      </div>
      {primussError && <Failure message={primussError} />}
      {gradeSyncReport && (
        <div className="grades-preview" role="status">
          <p>
            {t('gradeSyncSummary', {
              created: gradeSyncReport.created,
              updated: gradeSyncReport.updated,
              unchanged: gradeSyncReport.unchanged,
              skipped: gradeSyncReport.skipped,
            })}
          </p>
          {gradeSyncReport.warnings.map((warning, index) => (
            <p className="muted-text" key={index}>
              {warning}
            </p>
          ))}
        </div>
      )}
      {primussPreview && (
        <div className="grades-preview" role="status">
          {primussPreview.saved && <p>{t('registrationsSavedText')}</p>}
          {primussPreview.proof_id && primussPreview.proof_at && (
            <p>
              {t('proofLinePrefix', { date: localDate(primussPreview.proof_at) })}
              <ProofImageButton
                proofId={primussPreview.proof_id}
                label={t('openImageLink')}
                takenAt={localDate(primussPreview.proof_at)}
              />
            </p>
          )}
          <h3>{t('examsHeading')}</h3>
          {!primussPreview.exams.length && <p>{t('noExamsDetected')}</p>}
          {primussPreview.exams.map((exam, index) => (
            <div className="grades-module" key={`${exam.title}-${index}`}>
              <strong>{exam.title}</strong>
              <p>
                {t('registrationLine', { status: registrationLabel(t, exam.registration) })}
                {exam.registration_text ? t('portalTextSuffix', { text: exam.registration_text }) : ''}
              </p>
              <p>
                {t('examLine', {
                  date: exam.exam_at ? localDate(exam.exam_at) : t('unclearLabel'),
                  deadline: exam.registration_deadline ? localDate(exam.registration_deadline) : t('unclearLabel'),
                })}
              </p>
            </div>
          ))}
          <h3>{t('gradesHeading')}</h3>
          {!primussPreview.grades.length && <p>{t('noGradesDetected')}</p>}
          {primussPreview.grades.map((grade, index) => (
            <div className="grades-module" key={`${grade.title}-${index}`}>
              <strong>{grade.title}</strong>
              <p>
                {t('portalValueLine', {
                  value: grade.value ?? t('unclearLabel'),
                  ects: grade.ects ?? t('unclearLabel'),
                  status: grade.status ?? t('unclearLabel'),
                })}
              </p>
            </div>
          ))}
          {primussPreview.warnings.map((warning, index) => (
            <p className="muted-text" key={index}>
              {warning}
            </p>
          ))}
        </div>
      )}
      {savedExams && savedExams.length > 0 && (
        <div className="grades-preview">
          <h3>{t('recentRegistrationsHeading')}</h3>
          {savedExams.map((exam) => (
            <div className="grades-module" key={exam.id}>
              <strong>{exam.title}</strong>
              <p>
                {registrationLabel(t, exam.registration)}
                {t('checkedSuffix', { date: localDate(exam.checked_at) })}
                {exam.exam_at ? t('examSuffix', { date: localDate(exam.exam_at) }) : ''}
              </p>
              {exam.proof_id && (
                <ProofImageButton
                  proofId={exam.proof_id}
                  label={t('openProofImageLink')}
                  takenAt={localDate(exam.checked_at)}
                />
              )}
              <EntityProperties
                title={t('examDetailsTitle')}
                rows={[
                  { label: t('registrationRowLabel'), value: registrationLabel(t, exam.registration) },
                  {
                    label: t('examRowLabel'),
                    value: exam.exam_at ? localDate(exam.exam_at) : t('noExamDateText'),
                  },
                  { label: t('checkedRowLabel'), value: localDate(exam.checked_at) },
                  { label: t('proofRowLabel'), value: exam.proof_id ? t('proofSavedText') : t('noProofText') },
                ]}
                metadata={{ kind: 'exam', id: String(exam.id) }}
                activity={{ kind: 'exam', id: String(exam.id) }}
              />
              <PinButton kind="exam" id={exam.id} showLabel />
              <LinkedItems kind="exam" id={String(exam.id)} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}
