// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { localDate } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { useT } from '@/i18n/useT'
import { remaining, type DeadlineItem } from '@/lib/deadlineList'
import { PROGRESS_ICONS } from '@/lib/progress'

/** Due day, time left, title, state and course; the title opens the quick view for the whole row. */
export function DeadlineRow({
  item,
  now,
  onOpen,
  children,
}: {
  item: DeadlineItem
  now: Date
  onOpen: () => void
  children?: ReactNode
}) {
  const { t } = useT('deadlineList')
  const { t: progress } = useT('submissionStatus')
  const left = remaining(item.due_at, now)
  const finished = item.status === 'submitted' || item.status === 'graded' || item.status === 'done'
  const StatusIcon = item.status === 'done' ? Check : PROGRESS_ICONS[item.status]
  return (
    <li className="deadline-row" data-finished={finished || undefined}>
      <div className="deadline-row-date">
        {item.due_at ? (
          <time dateTime={item.due_at}>
            <span>{localDate(item.due_at, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
            <small>{localDate(item.due_at, { hour: '2-digit', minute: '2-digit' })}</small>
          </time>
        ) : (
          <span aria-hidden="true">—</span>
        )}
      </div>
      {/* Handed-in work has no time left and is never overdue. */}
      <span className="deadline-row-left" data-tone={left.tone}>
        {!finished && t(left.key, { count: left.count })}
      </span>
      <button type="button" className="deadline-row-title" onClick={onOpen}>
        {item.title}
      </button>
      <span className="deadline-row-meta">
        {item.status !== 'not_started' && (
          <span className="deadline-row-status" data-status={item.status}>
            <StatusIcon size={13} aria-hidden="true" />
            {item.status === 'done' ? t('statusDone') : progress(item.status)}
          </span>
        )}
        {item.course_id && item.course_name && <CourseChip id={item.course_id} name={item.course_name} />}
      </span>
      {children && <div className="deadline-row-extra">{children}</div>}
    </li>
  )
}
