// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useState } from 'react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { changeTask, moveTask, restoreTask, trashTask, type Task, type TaskPlace, type TaskStatus } from '@/lib/tasks'
import { TaskDrawer } from './TaskDrawer'

const NO_SEQUENCE: readonly string[] = []

/** Status changes, moves, the detail drawer and delete-with-undo, shared by every place that lists tasks. */
export function useTaskActions(tasks: readonly Task[]) {
  const { t } = useT('tasks')
  const canWrite = useWritableHost()
  const [shown, setShown] = useState<{ id: string; sequence: readonly string[] } | null>(null)
  const [removed, setRemoved] = useState<Task | null>(null)
  const [moving, setMoving] = useState<TaskPlace | null>(null)
  const [failure, setFailure] = useState('')
  const [busyId, setBusyId] = useState('')

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id)
    setFailure('')
    try {
      await action()
      return true
    } catch (cause) {
      setFailure(t('failed', { reason: extractApiErrorMessage(cause) }))
      return false
    } finally {
      setBusyId('')
    }
  }

  /** Without an order of its own, the drawer keeps paging through the one it already has. */
  const show = useCallback(
    (id: string, sequence?: readonly string[]) =>
      setShown((current) => ({ id, sequence: sequence ?? current?.sequence ?? NO_SEQUENCE })),
    [],
  )
  const setStatus = (task: Task, status: TaskStatus) => void run(task.id, () => changeTask(task, { status }))

  const remove = async (task: Task) => {
    setShown((current) => (current?.id === task.id ? null : current))
    if (await run(task.id, () => trashTask(task.id))) setRemoved(task)
  }

  /** The list shows the new place at once; a refused move falls back to what the host has. */
  const move = async (task: Task, place: Omit<TaskPlace, 'id'>) => {
    setMoving({ id: task.id, ...place })
    const saved = await run(task.id, () => moveTask(task, place))
    setMoving(null)
    return saved
  }

  const open = shown && tasks.find((task) => task.id === shown.id)
  const overlay = (
    <>
      {failure && <ActionFeedback tone="error" message={failure} />}
      {removed && (
        <div className="task-undo">
          <ActionFeedback tone="success" message={t('deleted', { title: removed.title })} />
          <Button
            variant="outline"
            size="sm"
            disabled={!canWrite}
            onClick={() => void run(removed.id, () => restoreTask(removed.id)).then((done) => done && setRemoved(null))}
          >
            {t('undo')}
          </Button>
        </div>
      )}
      {shown && open && (
        <TaskDrawer
          key={open.id}
          task={open}
          tasks={tasks}
          sequence={shown.sequence}
          disabled={!canWrite}
          actionFailure={failure}
          onShow={show}
          onClose={() => setShown(null)}
          onStatus={setStatus}
          onDelete={(task) => void remove(task)}
        />
      )}
    </>
  )

  return {
    canWrite,
    isBusy: (id: string) => busyId === id,
    setStatus,
    move,
    moving,
    show,
    isOpen: !!open,
    overlay,
  }
}
