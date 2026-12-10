// SPDX-License-Identifier: AGPL-3.0-or-later
import { PinButton } from '@/components/PinButton'
import { Link } from 'react-router-dom'

import { useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { request } from '@/api'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { Button } from '@/components/ui/button'
import { useCampusDay } from '@/hooks/useCampusDay'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import {
  buildTree,
  changeTask,
  labelsOf,
  STATUSES,
  TASKS_PATH,
  type Task,
  type TaskChanges,
  type TaskStatus,
  type TasksResponse,
} from '@/lib/tasks'
import { SubtaskAdd } from './SubtaskAdd'
import { DueChip, SubtaskProgress } from './TaskChips'
import { CourseField, DueField, LabelField } from './TaskFields'
import { StatusToggle, useStatusName } from './TaskRow'
import './Tasks.css'
import './TaskDrawer.css'

const TYPING = 'input,textarea,select,[contenteditable="true"]'

/** One task beside the list it came from; J and K page to the neighbours. */
export function TaskDrawer({
  task,
  tasks,
  sequence,
  disabled,
  actionFailure,
  onShow,
  onClose,
  onStatus,
  onDelete,
}: {
  task: Task
  tasks: readonly Task[]
  /** The tasks that were visible when the drawer opened, in their order. */
  sequence: readonly string[]
  disabled: boolean
  /** A status change or delete that failed; the page behind the drawer cannot show it. */
  actionFailure: string
  onShow: (id: string, sequence?: readonly string[]) => void
  onClose: () => void
  onStatus: (task: Task, status: TaskStatus) => void
  onDelete: (task: Task) => void
}) {
  const { t } = useT('tasks')
  const { t: entry } = useT('entry')
  const statusName = useStatusName()
  const { day } = useCampusDay()
  // The revision the draft was opened with: a later save elsewhere must surface as a conflict, not be overwritten.
  const [opened] = useState(task)
  const [revision, setRevision] = useState(task.revision)
  const [title, setTitle] = useState(opened.title)
  const [notes, setNotes] = useState(opened.notes)
  const [status, setStatus] = useState<TaskStatus>(opened.status)
  const [due, setDue] = useState(opened.due_on ?? '')
  const [course, setCourse] = useState(opened.course_id === null ? '' : String(opened.course_id))
  const [labels, setLabels] = useState(opened.labels)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const content = useRef<HTMLDivElement>(null)

  const parent = task.parent_id ? tasks.find((item) => item.id === task.parent_id) : undefined
  const subtasks = buildTree(tasks).find((node) => node.task.id === task.id)?.subtasks ?? []
  const present = sequence.filter((id) => tasks.some((item) => item.id === id))
  const index = present.indexOf(task.id)

  /** Saves what changed here; false leaves the drawer on this task with the reason shown. */
  async function save(): Promise<boolean> {
    const next = {
      title: title.trim(),
      notes,
      status,
      due_on: due || null,
      course_id: course ? Number(course) : null,
      labels,
    }
    const changes = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => JSON.stringify(opened[key as keyof typeof next]) !== JSON.stringify(value),
      ),
    ) as TaskChanges
    if (!Object.keys(changes).length) return true
    if (disabled || !next.title) return false
    setBusy(true)
    setFailure('')
    try {
      await changeTask({ id: opened.id, revision }, changes)
      return true
    } catch (cause) {
      const reason = t('failed', { reason: extractApiErrorMessage(cause) })
      // Saved elsewhere meanwhile: saving again applies only the fields edited here.
      const newer = await request<TasksResponse>(TASKS_PATH)
        .then((list) => list.tasks.find((item) => item.id === opened.id))
        .catch(() => undefined)
      if (newer && newer.revision !== revision) {
        setRevision(newer.revision)
        setFailure(`${reason} ${t('saveAgain')}`)
      } else setFailure(reason)
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Leaving for another task keeps what was typed here. */
  async function leave(id: string, order?: readonly string[]) {
    if (!busy && (await save())) onShow(id, order)
  }
  const page = (step: number) => {
    const target = present[index + step]
    if (index >= 0 && target) void leave(target)
  }
  function keys(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
    if (event.target instanceof Element && event.target.closest(TYPING)) return
    const key = event.key.toLowerCase()
    if (key !== 'j' && key !== 'k') return
    event.preventDefault()
    page(key === 'j' ? 1 : -1)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        ref={content}
        tabIndex={-1}
        className="task-drawer"
        onKeyDown={keys}
        onOpenAutoFocus={(event) => {
          // The drawer itself takes the focus, so J and K work right away.
          event.preventDefault()
          content.current?.focus()
        }}
      >
        <header className="task-drawer-head">
          <DialogTitle>{t('editTitle')}</DialogTitle>
          <DialogDescription className="sr-only">{t('editDescription')}</DialogDescription>
          {index >= 0 && present.length > 1 && (
            <div className="task-pager">
              <button
                type="button"
                aria-label={t('previousTask')}
                title={t('previousTask')}
                disabled={busy || index === 0}
                onClick={() => page(-1)}
              >
                <ChevronUp size={15} aria-hidden="true" />
              </button>
              <span aria-live="polite">{t('pagePosition', { index: index + 1, total: present.length })}</span>
              <button
                type="button"
                aria-label={t('nextTask')}
                title={t('nextTask')}
                disabled={busy || index === present.length - 1}
                onClick={() => page(1)}
              >
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save().then((saved) => saved && onClose())
          }}
        >
          {parent && (
            <button
              type="button"
              className="task-back task-field-wide"
              onClick={() => void leave(parent.id, [parent.id])}
            >
              <ArrowLeft size={13} aria-hidden="true" /> {t('backToParent', { title: parent.title })}
            </button>
          )}
          <label className="task-field task-field-wide">
            <span className="sr-only">{t('titleLabel')}</span>
            <input
              className="task-title-input"
              value={title}
              maxLength={300}
              required
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <div className="task-field task-field-wide">
            <span id="task-status-label">{t('statusLabel')}</span>
            <div className="task-status-choice" role="group" aria-labelledby="task-status-label">
              {STATUSES.map((value) => (
                <button
                  type="button"
                  key={value}
                  data-state={value}
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                >
                  {statusName(value)}
                </button>
              ))}
            </div>
          </div>
          <DueField value={due} onChange={setDue} />
          <CourseField value={course} onChange={setCourse} />
          <LabelField value={labels} onChange={setLabels} suggestions={labelsOf(tasks)} />
          <label className="task-field task-field-wide">
            <span>{t('notesLabel')}</span>
            <textarea rows={4} maxLength={20000} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
          {!task.parent_id && (
            <section className="task-subtasks task-field-wide" aria-label={t('subtasks')}>
              <h3>
                {t('subtasks')}
                <SubtaskProgress done={task.subtask_done} total={task.subtask_total} />
              </h3>
              {subtasks.length > 0 && (
                <ul className="task-list">
                  {subtasks.map((item) => (
                    <li className="task-row" data-status={item.status} key={item.id}>
                      <StatusToggle task={item} disabled={disabled} onStatus={onStatus} />
                      <button
                        type="button"
                        className="task-title"
                        aria-label={t('editLabel', { title: item.title })}
                        onClick={() =>
                          void leave(
                            item.id,
                            subtasks.map((sibling) => sibling.id),
                          )
                        }
                      >
                        {item.title}
                      </button>
                      {item.due_on && <DueChip due={item.due_on} today={day} done={item.status === 'done'} />}
                      <button
                        type="button"
                        className="task-remove"
                        disabled={disabled}
                        aria-label={t('removeSubtask', { title: item.title })}
                        onClick={() => onDelete(item)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <SubtaskAdd parentId={task.id} />
            </section>
          )}
          {(failure || actionFailure) && (
            <p role="alert" className="task-error task-field-wide">
              {failure || actionFailure}
            </p>
          )}
          <div className="task-dialog-actions task-field-wide">
            <Link className="task-dialog-page" to={`/tasks/${opened.id}`} onClick={onClose}>{entry('taskAsPage')}</Link>
            <PinButton kind="task" id={opened.id} showLabel />
            <Button type="button" variant="ghost" disabled={disabled || busy} onClick={() => onDelete(opened)}>
              {t('delete')}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={disabled || busy || !title.trim()}>
              {t('save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
