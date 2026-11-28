// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { GripVertical } from 'lucide-react'
import { CourseChip } from '@/components/CourseChip'
import { useT } from '@/i18n/useT'
import { STATUSES, type BoardColumns, type Task, type TaskNode, type TaskStatus } from '@/lib/tasks'
import { DueChip, LabelChips, SubtaskProgress } from './TaskChips'
import { useStatusName } from './TaskRow'
import { useBoardDrag, type DropTarget } from './useBoardDrag'
import './TaskBoard.css'

const DONE_SHOWN = 12

/** Where Shift and an arrow key take a card; null when it cannot go further. */
export function keyboardTarget(columns: BoardColumns, task: Task, key: string): DropTarget | null {
  const column = columns[task.status].map((node) => node.task.id)
  const at = column.indexOf(task.id)
  if (key === 'ArrowUp') return at > 0 ? { status: task.status, beforeId: column[at - 1] } : null
  if (key === 'ArrowDown')
    return at >= 0 && at < column.length - 1 ? { status: task.status, beforeId: column[at + 2] ?? null } : null
  const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0
  const status = step ? STATUSES[STATUSES.indexOf(task.status) + step] : undefined
  return status ? { status, beforeId: null } : null
}

function CardBody({ node, today }: { node: TaskNode; today: string }) {
  const { task, due } = node
  return (
    <span className="task-card-meta">
      {task.course_id !== null && task.course_name && <CourseChip id={task.course_id} name={task.course_name} />}
      <LabelChips labels={task.labels} />
      <SubtaskProgress done={task.subtask_done} total={task.subtask_total} />
      {due && <DueChip due={due} today={today} done={task.status === 'done'} fromSubtask={due !== task.due_on} />}
    </span>
  )
}

export function TaskBoard({
  columns,
  today,
  disabled,
  onMove,
  onOpen,
}: {
  columns: BoardColumns
  today: string
  disabled: boolean
  onMove: (task: Task, target: DropTarget) => void
  onOpen: (task: Task, sequence: readonly string[]) => void
}) {
  const { t } = useT('tasks')
  const statusName = useStatusName()
  const [allDone, setAllDone] = useState(false)
  const nodes = STATUSES.flatMap((status) => columns[status])
  const order = nodes.map((node) => node.task.id)
  const { drag, start } = useBoardDrag((id, target) => {
    const node = nodes.find((item) => item.task.id === id)
    if (!node) return
    // Dropped where it already is: nothing to save.
    const column = columns[node.task.status].map((item) => item.task.id)
    const next = column[column.indexOf(id) + 1] ?? null
    if (target.status === node.task.status && target.beforeId === next) return
    onMove(node.task, target)
  })
  const lifted = drag && nodes.find((node) => node.task.id === drag.id)

  // A card moved by keyboard keeps the focus in its new place.
  const refocus = useRef('')
  useEffect(() => {
    if (!refocus.current) return
    const card = document.querySelector<HTMLElement>(`[data-task-focus="${CSS.escape(refocus.current)}"]`)
    if (card && card !== document.activeElement) card.focus()
  })

  function keys(event: KeyboardEvent, task: Task) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !event.key.startsWith('Arrow')) return
    event.preventDefault()
    const target = keyboardTarget(columns, task, event.key)
    if (!target || disabled) return
    refocus.current = task.id
    onMove(task, target)
  }

  return (
    <>
      <p id="task-board-help" className="task-board-help">
        {t('boardHelp')}
      </p>
      <div className="task-board" data-dragging={drag ? true : undefined}>
        {STATUSES.map((status: TaskStatus) => {
          const column = columns[status]
          const visible = status === 'done' && !allDone ? column.slice(0, DONE_SHOWN) : column
          const over = drag?.target?.status === status ? drag.target : null
          return (
            <section
              className="task-column"
              data-column={status}
              data-over={over ? true : undefined}
              aria-label={statusName(status)}
              key={status}
            >
              <h3>
                <i aria-hidden="true" />
                {statusName(status)} <span>{column.length}</span>
              </h3>
              <ul>
                {visible.map((node) => (
                  <li
                    className="task-card"
                    data-card={node.task.id}
                    data-lifted={drag?.id === node.task.id || undefined}
                    data-drop-before={over?.beforeId === node.task.id || undefined}
                    key={node.task.id}
                    onPointerDown={disabled ? undefined : (event) => start(event, node.task.id)}
                    onBlur={() => {
                      refocus.current = ''
                    }}
                  >
                    <span className="task-grip" title={t('dragHandle', { title: node.task.title })} aria-hidden="true">
                      <GripVertical size={14} />
                    </span>
                    <button
                      type="button"
                      className="task-card-open"
                      data-task-focus={node.task.id}
                      aria-label={t('editLabel', { title: node.task.title })}
                      aria-describedby="task-board-help"
                      onClick={() => onOpen(node.task, order)}
                      onKeyDown={(event) => keys(event, node.task)}
                    >
                      <strong>{node.task.title}</strong>
                      <CardBody node={node} today={today} />
                    </button>
                    <select
                      className="task-card-move"
                      aria-label={t('moveTo', { title: node.task.title })}
                      value={status}
                      disabled={disabled}
                      onChange={(event) =>
                        onMove(node.task, { status: event.target.value as TaskStatus, beforeId: null })
                      }
                    >
                      {STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {statusName(value)}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
              {!column.length && <p className="task-column-empty">{t('columnEmpty')}</p>}
              {visible.length < column.length && (
                <button type="button" className="task-column-more" onClick={() => setAllDone(true)}>
                  {t('showAllDone', { count: column.length })}
                </button>
              )}
            </section>
          )
        })}
      </div>
      {drag && lifted && (
        <div
          className="task-card task-card-ghost"
          style={{ width: drag.width, transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <strong>{lifted.task.title}</strong>
          <CardBody node={lifted} today={today} />
        </div>
      )}
    </>
  )
}
