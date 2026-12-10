// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleSlash,
  ClipboardList,
  Clock3,
  Paperclip,
} from 'lucide-react'
import { useState } from 'react'
import { Empty } from '@/components/State'
import { useT } from '@/i18n/useT'
import { dayAndTime, relativeDay } from '@/lib/courseDates'
import { groupTasks, statusLabel, type TaskRow, type TaskState } from './taskRows'
import { MoodleLink } from './MoodleLink'

const STATE_ICONS: Record<TaskState, typeof Clock3> = {
  open: Circle,
  overdue: CircleAlert,
  past: Clock3,
  done: CheckCircle2,
  removed: CircleSlash,
}

function TaskCard({ row, onOpen }: { row: TaskRow; onOpen: (id: number) => void }) {
  const { t } = useT('courses')
  const { assignment, extra, state, due } = row
  const status = statusLabel(row)
  const Icon = STATE_ICONS[state]
  const files = extra?.attachments.length ?? 0
  return (
    <li className="course-task-row">
      <button
        type="button"
        id={`assignment-${assignment.id}`}
        className="course-task-card anchor-target"
        data-state={state}
        onClick={() => onOpen(assignment.id)}
      >
        <span className="course-task-icon">
          <Icon size={18} aria-hidden="true" />
        </span>
        <span className="course-task-copy">
          <strong>{assignment.title}</strong>
          <span>
            {due ? dayAndTime(due) : t('noDeadline')}
            {due && (state === 'open' || state === 'overdue') && (
              <b className="course-task-remaining">{relativeDay(due)}</b>
            )}
          </span>
          {assignment.delivery === 'in_person' && <small>{t('deliveryInPerson')}</small>}
        </span>
        <span className="course-task-chips">
          {files > 0 && (
            <span className="course-chip-plain" title={t('attachmentCount', { count: files })}>
              <Paperclip size={12} aria-hidden="true" />
              <span aria-hidden="true">{files}</span>
              <span className="sr-only">{t('attachmentCount', { count: files })}</span>
            </span>
          )}
          {status && (
            <span className="course-status" data-tone={status.tone}>
              {t(status.key)}
            </span>
          )}
          {extra?.grade && (
            <span className="course-status is-grade">
              <span className="sr-only">{t('gradeLabel')}: </span>
              {extra.grade}
            </span>
          )}
        </span>
        <ChevronRight className="course-task-arrow" size={16} aria-hidden="true" />
      </button>
      <MoodleLink url={assignment.url} about={assignment.title} iconOnly />
    </li>
  )
}

export function CourseTasks({ rows, onOpen }: { rows: TaskRow[]; onOpen: (id: number) => void }) {
  const { t } = useT('courses')
  const [goneShown, setGoneShown] = useState(false)
  if (!rows.length) return <Empty icon={ClipboardList} title={t('noTasksTitle')} text={t('noTasksText')} />
  return (
    <>
      {groupTasks(rows).map((group) => {
        // Entries Moodle no longer offers are folded away until asked for.
        const folds = group.key === 'removed'
        const open = !folds || goneShown
        const label = (
          <>
            {t(`taskGroup_${group.key}`)} <span>{group.rows.length}</span>
          </>
        )
        return (
          <section className="course-task-group" key={group.key} aria-labelledby={`tasks-${group.key}`}>
            <h2 id={`tasks-${group.key}`}>
              {folds ? (
                <button type="button" aria-expanded={open} onClick={() => setGoneShown(!open)}>
                  <ChevronDown size={16} aria-hidden="true" />
                  {label}
                </button>
              ) : (
                label
              )}
            </h2>
            {open && (
              <ul className="course-task-list">
                {group.rows.map((row) => (
                  <TaskCard key={row.assignment.id} row={row} onOpen={onOpen} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </>
  )
}
