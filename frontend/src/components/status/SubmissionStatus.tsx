// SPDX-License-Identifier: AGPL-3.0-or-later
import { localDate, useApi } from '@/api'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import {
  PROGRESS_ICONS,
  PROGRESS_STATUSES,
  progressDependents,
  progressPath,
  type Progress,
  type ProgressStatus,
} from '@/lib/progress'
import { StatusControl } from './StatusControl'
import { useStatusWrite } from './useStatusWrite'

/** The student's own hand-in status of one assignment; a confirmed Moodle submission presets it. */
export function SubmissionStatus({
  assignmentId,
  courseId,
  removed = false,
}: {
  assignmentId: number
  courseId?: number | null
  removed?: boolean
}) {
  const { t } = useT('submissionStatus')
  const path = progressPath(assignmentId)
  const { data, error, reload } = useApi<Progress>(path)
  const canWrite = useWritableHost()
  const write = useStatusWrite<Progress, ProgressStatus>({
    path,
    data,
    reload,
    payload: (base, status) => ({ status, expected_revision: base.revision }),
    current: (base) => base.status,
    allowed: canWrite && !removed,
    invalidate: progressDependents(assignmentId, courseId),
    messages: { saved: t('saved'), undone: t('undone') },
  })
  const note =
    data?.origin === 'moodle' && data.moodle_checked_at
      ? t('fromMoodle', { date: localDate(data.moodle_checked_at) })
      : undefined
  return (
    <StatusControl<ProgressStatus>
      title={t('title')}
      options={PROGRESS_STATUSES.map((value) => ({ value, label: t(value), icon: PROGRESS_ICONS[value] }))}
      value={data?.status}
      ready={!!data?.status}
      disabled={!canWrite || removed}
      pending={write.pending}
      loadError={error}
      error={write.error}
      note={note}
      message={write.message}
      labels={{ loading: t('loading'), saving: t('saving'), retry: t('retry'), undo: t('undo') }}
      onSelect={write.select}
      onRetry={reload}
      onUndo={write.undo}
    />
  )
}
