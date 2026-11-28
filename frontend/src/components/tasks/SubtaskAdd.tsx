// SPDX-License-Identifier: AGPL-3.0-or-later

import { Plus } from 'lucide-react'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { useCreateTask } from './useCreateTask'

/** Enter adds a subtask and leaves the field ready for the next one. */
export function SubtaskAdd({ parentId }: { parentId: string }) {
  const { t } = useT('tasks')
  const canWrite = useWritableHost()
  const { title, setTitle, busy, failure, submit } = useCreateTask(`tasks:subtask-draft:${parentId}`)
  const add = () => void submit({ parent_id: parentId, due_on: null, course_id: null })

  return (
    <div className="subtask-add">
      <Plus size={14} aria-hidden="true" />
      <input
        aria-label={t('addSubtask')}
        placeholder={t('subtaskPlaceholder')}
        maxLength={300}
        value={title}
        disabled={!canWrite}
        aria-busy={busy}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          // Also inside the task drawer: Enter adds the subtask instead of saving the task.
          event.preventDefault()
          add()
        }}
      />
      {title.trim() && (
        <button type="button" disabled={!canWrite || busy} onClick={add}>
          {t('add')}
        </button>
      )}
      {failure && (
        <p role="alert" className="task-error">
          {failure}
        </p>
      )}
    </div>
  )
}
