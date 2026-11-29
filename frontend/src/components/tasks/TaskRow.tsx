// SPDX-License-Identifier: AGPL-3.0-or-later

import { Check, ChevronRight } from 'lucide-react'
import { CourseChip } from '@/components/CourseChip'
import { useT } from '@/i18n/useT'
import { nextStatus, type Task, type TaskStatus } from '@/lib/tasks'
import { DueChip, LabelChips, SubtaskProgress } from './TaskChips'
import './Tasks.css'

const STATUS_KEY = { open: 'statusOpen', doing: 'statusDoing', done: 'statusDone' } as const

export function useStatusName() {
  const { t } = useT('tasks')
  return (status: TaskStatus) => t(STATUS_KEY[status])
}

export function StatusToggle({
  task,
  disabled,
  onStatus,
}: {
  task: Task
  disabled: boolean
  onStatus: (task: Task, status: TaskStatus) => void
}) {
  const { t } = useT('tasks')
  const statusName = useStatusName()
  return (
    <button
      type="button"
      className="task-status"
      data-state={task.status}
      disabled={disabled}
      aria-label={t('statusButton', {
        title: task.title,
        status: statusName(task.status),
        next: statusName(nextStatus(task.status)),
      })}
      title={statusName(task.status)}
      onClick={() => onStatus(task, nextStatus(task.status))}
    >
      <span aria-hidden="true">{task.status === 'done' && <Check size={11} strokeWidth={3.5} />}</span>
    </button>
  )
}

export function TaskRow({
  task,
  today,
  disabled,
  onStatus,
  onOpen,
  due = task.due_on,
  expanded,
  onToggle,
  compact = false,
  showCourse = true,
}: {
  task: Task
  today: string
  disabled: boolean
  onStatus: (task: Task, status: TaskStatus) => void
  onOpen: (task: Task) => void
  /** The earliest open date, which may come from a subtask. */
  due?: string | null
  expanded?: boolean
  onToggle?: () => void
  compact?: boolean
  /** A subtask repeats the course only when it differs from its parent's. */
  showCourse?: boolean
}) {
  const { t } = useT('tasks')
  return (
    <li className="task-row" data-status={task.status} data-compact={compact || undefined} data-entry={`task:${task.id}`} data-entry-title={task.title}>
      {!compact &&
        (onToggle && task.subtask_total ? (
          <button
            type="button"
            className="task-expand"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'hideSubtasks' : 'showSubtasks', { title: task.title })}
            onClick={onToggle}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        ) : (
          <span className="task-expand-space" aria-hidden="true" />
        ))}
      <StatusToggle task={task} disabled={disabled} onStatus={onStatus} />
      <button
        type="button"
        className="task-title"
        data-task-focus={task.id}
        aria-label={t('editLabel', { title: task.title })}
        onClick={() => onOpen(task)}
      >
        {task.title}
      </button>
      <span className="task-meta">
        {!compact && <LabelChips labels={task.labels} />}
        <SubtaskProgress done={task.subtask_done} total={task.subtask_total} />
        {showCourse && task.course_id !== null && task.course_name && (
          <CourseChip id={task.course_id} name={task.course_name} />
        )}
        {due && <DueChip due={due} today={today} done={task.status === 'done'} fromSubtask={due !== task.due_on} />}
      </span>
    </li>
  )
}
