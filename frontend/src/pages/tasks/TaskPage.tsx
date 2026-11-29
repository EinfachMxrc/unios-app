// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, ListChecks, RotateCcw, Trash2 } from 'lucide-react'
import { activeIntlLocale, useApi } from '@/api'
import { ActionFeedback } from '@/components/ActionFeedback'
import { EntryRail } from '@/components/entry/EntryRail'
import { PinButton } from '@/components/PinButton'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { TrashUndo } from '@/components/TrashUndo'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { changeTask, TASKS_PATH, type Task, type TaskChanges } from '@/lib/tasks'
import { timetableDate } from '@/lib/timetable'
import { moveToTrash } from '@/lib/trash'
import { TaskEditor } from './TaskEditor'
import { TaskProperties } from './TaskProperties'
import './TaskPage.css'

/** One personal task as a page: text on the left, properties and relations on the right. */
export function TaskPage() {
  const { id = '' } = useParams()
  const { t } = useT('entry')
  const { t: tasks } = useT('tasks')
  const { t: trash } = useT('trash')
  const canWrite = useWritableHost()
  const { data, loading, error, reload, updatedAt } = useApi<Task>(`${TASKS_PATH}/${encodeURIComponent(id)}`)
  const [trashed, setTrashed] = useState<string | null>(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  // A cached answer for another id must never be edited under this address.
  const task = data?.id === id ? data : undefined

  const crumbs = [
    { label: t('taskCrumbDeadlines'), to: '/deadlines' },
    { label: t('taskCrumbMine'), to: '/deadlines#tasks' },
  ]

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setFailure('')
    try {
      await action()
      return true
    } catch (cause) {
      setFailure(tasks('failed', { reason: extractApiErrorMessage(cause) }))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function change(changes: TaskChanges) {
    if (!task) return undefined
    let saved: Task | undefined
    await run(async () => {
      saved = await changeTask(task, changes)
    })
    return saved
  }

  if (trashed !== null || !task)
    return (
      <Shell title={t('taskKind')} breadcrumbs={crumbs} cachedAt={updatedAt}>
        {trashed !== null ? (
          <TrashUndo
            item={{ kind: 'task', id, title: trashed }}
            onDismiss={() => undefined}
            onRestored={() => {
              setTrashed(null)
              reload()
            }}
          />
        ) : loading ? (
          <Loading />
        ) : (
          <>
            <Empty
              icon={ListChecks}
              title={t('taskMissingTitle')}
              text={t('taskMissingText')}
              action={
                <Button asChild variant="outline">
                  <Link to="/trash">{t('taskOpenTrash')}</Link>
                </Button>
              }
            />
            {error && <Failure message={error} retry={reload} />}
          </>
        )}
        <p className="task-page-back">
          <Link to="/deadlines#tasks">{t('taskBack')}</Link>
        </p>
      </Shell>
    )

  const done = task.status === 'done'
  const stamp = (value: string) =>
    new Intl.DateTimeFormat(activeIntlLocale(), {
      timeZone: 'Europe/Berlin',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(timetableDate(value))
  return (
    <Shell
      title={task.title}
      description={t('taskKind')}
      breadcrumbs={[...crumbs, { label: task.title, to: `/tasks/${id}` }]}
      cachedAt={updatedAt}
      actions={
        canWrite && (
          <>
            <PinButton kind="task" id={task.id} showLabel />
            <Button
              size="sm"
              variant={done ? 'outline' : 'default'}
              disabled={busy}
              onClick={() => void change({ status: done ? 'open' : 'done' })}
            >
              {done ? <RotateCcw size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
              {done ? t('taskReopen') : t('taskMarkDone')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label={trash('moveToTrashLabel', { title: task.title })}
              onClick={() => void run(() => moveToTrash('task', id)).then((moved) => moved && setTrashed(task.title))}
            >
              <Trash2 size={15} aria-hidden="true" /> {trash('moveToTrash')}
            </Button>
          </>
        )
      }
    >
      {failure && <ActionFeedback tone="error" message={failure} />}
      <div className="task-page">
        <TaskEditor key={task.id} task={task} disabled={!canWrite} />
        <EntryRail
          preferOpen
          kind="task"
          id={id}
          editor={<TaskProperties key={task.id} task={task} disabled={!canWrite || busy} onChange={change} />}
          rows={[
            { label: t('taskCreated'), value: stamp(task.created_at) },
            { label: t('taskUpdated'), value: stamp(task.updated_at) },
            ...(task.completed_at ? [{ label: t('taskCompleted'), value: stamp(task.completed_at) }] : []),
          ]}
        />
      </div>
    </Shell>
  )
}
