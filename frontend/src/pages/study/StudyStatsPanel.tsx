// SPDX-License-Identifier: AGPL-3.0-or-later

import { useT } from '@/i18n/useT'
import { useApi } from '@/api'
import { Panel } from '@/components/State'
import type { StudyStats } from '@/studyTypes'

/** The last seven days: how often, and how much was remembered. */
export function StudyStatsPanel() {
  const { t } = useT('study')
  const { data: stats } = useApi<StudyStats>('/api/anki/study/stats')
  const days = stats?.daily_reviews ?? []
  const busiest = Math.max(1, ...days.map((day) => day.count))
  return (
    <Panel title={t('statsTitle')}>
      <p className="muted-text mb-3">
        {stats?.retention === null || stats?.retention === undefined
          ? t('retentionInsufficient')
          : t('retentionSummary', { percent: Math.round(stats.retention * 100) })}
      </p>
      <div className="study-week" role="group" aria-label={t('dailyReviewsAria')}>
        {days.map((day) => (
          <div key={day.day}>
            <div className="study-week-bar">
              <div style={{ height: `${day.count ? Math.max(8, (day.count / busiest) * 100) : 0}%` }} />
            </div>
            <span>{day.day.slice(5)}</span>
            <strong>{day.count}</strong>
          </div>
        ))}
      </div>
    </Panel>
  )
}
