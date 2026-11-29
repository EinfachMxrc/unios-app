// SPDX-License-Identifier: AGPL-3.0-or-later
import { useT } from '@/i18n/useT'
import type { CourseSummary } from '@/types'
import './TaskProgress.css'

/** How many of a course's tasks are handed in; overdue ones are named, never only coloured. */
export function TaskProgress({ progress }: { progress: CourseSummary['progress'] }) {
  const { t } = useT('courses')
  if (!progress.total) return <span className="task-progress is-empty">{t('progressNone')}</span>
  const share = (count: number) => `${(count / progress.total) * 100}%`
  return (
    <span className="task-progress">
      <span className="task-progress-text">
        {t('progressDone', { done: progress.done, count: progress.total })}
        {progress.overdue > 0 && (
          <span className="task-progress-overdue">{t('progressOverdue', { count: progress.overdue })}</span>
        )}
      </span>
      <span
        className="task-progress-bar"
        role="progressbar"
        aria-label={t('progressLabel')}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
      >
        <span className="is-done" style={{ width: share(progress.done) }} />
        <span className="is-overdue" style={{ width: share(progress.overdue) }} />
      </span>
    </span>
  )
}
