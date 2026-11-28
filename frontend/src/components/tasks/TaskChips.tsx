// SPDX-License-Identifier: AGPL-3.0-or-later

import { CalendarClock } from 'lucide-react'
import { activeIntlLocale } from '@/api'
import { useT } from '@/i18n/useT'
import { dueInfo, dueLabel } from '@/lib/tasks'
import './Tasks.css'

/** How much time is left: red once overdue, orange on the day itself. */
export function DueChip({
  due,
  today,
  done = false,
  fromSubtask = false,
}: {
  due: string
  today: string
  done?: boolean
  fromSubtask?: boolean
}) {
  const { t } = useT('tasks')
  const locale = activeIntlLocale()
  const { tone, days } = dueInfo(due, today)
  const label = dueLabel(due, today, locale)
  const date =
    label.kind === 'today'
      ? t('dueToday')
      : label.kind === 'tomorrow'
        ? t('dueTomorrow')
        : label.kind === 'yesterday'
          ? t('dueYesterday')
          : 'value' in label
            ? label.value
            : due
  const text = done
    ? date
    : tone === 'overdue'
      ? days === -1
        ? t('overdueYesterday')
        : t('overdueDays', { count: -days })
      : tone === 'today'
        ? t('dueToday')
        : tone === 'soon'
          ? days === 1
            ? t('dueTomorrow')
            : t('inDays', { count: days })
          : date
  const full = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'full' }).format(
    new Date(`${due}T12:00:00Z`),
  )
  return (
    <time
      className="task-due"
      data-tone={done ? 'done' : tone}
      dateTime={due}
      title={fromSubtask ? t('dueFromSubtask', { date: full }) : full}
    >
      {fromSubtask && <CalendarClock size={11} aria-hidden="true" />}
      {text}
    </time>
  )
}

export function LabelChips({ labels }: { labels: readonly string[] }) {
  if (!labels.length) return null
  return (
    <span className="task-labels">
      {labels.map((label) => (
        <span className="task-label" key={label} title={label}>
          {label}
        </span>
      ))}
    </span>
  )
}

export function SubtaskProgress({ done, total }: { done: number; total: number }) {
  const { t } = useT('tasks')
  if (!total) return null
  return (
    <span className="task-progress" data-complete={done === total || undefined}>
      <span className="task-progress-track" aria-hidden="true">
        <span style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
      <span aria-hidden="true">
        {done}/{total}
      </span>
      <span className="sr-only">{t('progress', { done, total })}</span>
    </span>
  )
}
