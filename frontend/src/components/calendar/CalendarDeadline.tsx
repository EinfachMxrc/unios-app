// SPDX-License-Identifier: AGPL-3.0-or-later
import { AlarmClock, Check } from 'lucide-react'
import { localDate } from '@/api'
import { useT } from '@/i18n/useT'
import { courseHue } from '@/lib/courseHue'
import type { DeadlineItem } from '@/lib/deadlineList'

/** A due date in the calendar: marked as such, in its course colour, struck through once finished. */
export function CalendarDeadline({
  item,
  time = true,
  onOpen,
}: {
  item: DeadlineItem
  time?: boolean
  onOpen: () => void
}) {
  const { t } = useT('calendarWorkspace')
  const finished = item.status === 'submitted' || item.status === 'graded' || item.status === 'done'
  const label = t(finished ? 'deadlineDone' : 'deadlineLabel', { title: item.title })
  const due = localDate(item.due_at, { hour: '2-digit', minute: '2-digit' })
  const Icon = finished ? Check : AlarmClock
  return (
    <button
      type="button"
      className="calendar-deadline"
      data-hue={item.course_id ? courseHue(item.course_id) : undefined}
      data-finished={finished || undefined}
      aria-label={`${label} · ${due}`}
      title={`${label} · ${due}${item.course_name ? ` · ${item.course_name}` : ''}`}
      onClick={onOpen}
    >
      <Icon size={12} aria-hidden="true" />
      {time && <time dateTime={item.due_at ?? undefined}>{due}</time>}
      <span>{item.title}</span>
    </button>
  )
}
