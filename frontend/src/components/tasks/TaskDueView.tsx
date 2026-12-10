// SPDX-License-Identifier: AGPL-3.0-or-later

import { useT } from '@/i18n/useT'
import { BUCKETS, type Bucket, type Task, type TaskGroups, type TaskNode, type TaskStatus } from '@/lib/tasks'
import { SubtaskAdd } from './SubtaskAdd'
import { TaskRow } from './TaskRow'

const HEADINGS = {
  overdue: 'groupOverdue',
  today: 'groupToday',
  week: 'groupWeek',
  later: 'groupLater',
  undated: 'groupUndated',
  done: 'groupDone',
} as const satisfies Record<Bucket, string>

export function TaskDueView({
  groups,
  today,
  isDisabled,
  expanded,
  doneOpen,
  onDoneToggle,
  onToggle,
  onStatus,
  onOpen,
}: {
  groups: TaskGroups
  today: string
  isDisabled: (id: string) => boolean
  expanded: readonly string[]
  doneOpen: boolean
  onDoneToggle: (open: boolean) => void
  onToggle: (id: string) => void
  onStatus: (task: Task, status: TaskStatus) => void
  onOpen: (task: Task, sequence: readonly string[]) => void
}) {
  const { t } = useT('tasks')
  const order = BUCKETS.filter((bucket) => bucket !== 'done' || doneOpen).flatMap((bucket) =>
    groups[bucket].map((node) => node.task.id),
  )
  const rows = (nodes: TaskNode[]) => (
    <ul className="task-list">
      {nodes.map(({ task, subtasks, due }) => {
        const open = expanded.includes(task.id) && subtasks.length > 0
        return [
          <TaskRow
            key={task.id}
            task={task}
            today={today}
            due={due}
            disabled={isDisabled(task.id)}
            expanded={open}
            onToggle={() => onToggle(task.id)}
            onStatus={onStatus}
            onOpen={(item) => onOpen(item, order)}
          />,
          open && (
            <li key={`${task.id}:subtasks`} className="task-nested">
              <ul className="task-list" aria-label={t('subtasks')}>
                {subtasks.map((item) => (
                  <TaskRow
                    key={item.id}
                    task={item}
                    today={today}
                    showCourse={item.course_id !== task.course_id}
                    disabled={isDisabled(item.id)}
                    onStatus={onStatus}
                    onOpen={(subtask) =>
                      onOpen(
                        subtask,
                        subtasks.map((sibling) => sibling.id),
                      )
                    }
                  />
                ))}
              </ul>
              <SubtaskAdd parentId={task.id} />
            </li>
          ),
        ]
      })}
    </ul>
  )
  return (
    <div className="task-due-view">
      {BUCKETS.map((bucket) => {
        const nodes = groups[bucket]
        if (!nodes.length) return null
        if (bucket === 'done')
          return (
            <details
              className="task-group"
              data-group={bucket}
              key={bucket}
              open={doneOpen}
              onToggle={(event) => onDoneToggle(event.currentTarget.open)}
            >
              <summary>
                {t(HEADINGS[bucket])} <span>{nodes.length}</span>
              </summary>
              {rows(nodes)}
            </details>
          )
        return (
          <section className="task-group" data-group={bucket} key={bucket}>
            <h3>
              {t(HEADINGS[bucket])} <span>{nodes.length}</span>
            </h3>
            {rows(nodes)}
          </section>
        )
      })}
    </div>
  )
}
