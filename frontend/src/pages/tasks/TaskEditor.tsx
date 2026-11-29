// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type KeyboardEvent } from 'react'
import { request } from '@/api'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { changeTask, TASKS_PATH, type Task, type TaskChanges } from '@/lib/tasks'
import { useWorkspaceState } from '@/lib/workspaceState'

type Text = Pick<Task, 'title' | 'notes'>
/** What was typed, plus the saved text it started from, so only edited fields are sent. */
type Draft = Text & { revision: number; base: Text }

const isDraft = (value: unknown): value is Draft | null =>
  value === null ||
  (typeof value === 'object' && typeof (value as Draft).title === 'string' && typeof (value as Draft).base === 'object')

/** Title and notes. Unsaved text survives switching tabs inside this window. */
export function TaskEditor({ task, disabled }: { task: Task; disabled: boolean }) {
  const { t } = useT('entry')
  const { t: tasks } = useT('tasks')
  const [draft, setDraft] = useWorkspaceState<Draft | null>(`task:${task.id}:draft`, null, {
    persist: false,
    valid: isDraft,
  })
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState('')
  const title = draft?.title ?? task.title
  const notes = draft?.notes ?? task.notes
  const dirty = !!draft && (draft.title !== draft.base.title || draft.notes !== draft.base.notes)

  function edit(change: Partial<Text>) {
    setSaved(false)
    setDraft((current) => ({
      ...(current ?? {
        title: task.title,
        notes: task.notes,
        revision: task.revision,
        base: { title: task.title, notes: task.notes },
      }),
      ...change,
    }))
  }

  async function save() {
    if (!draft || !dirty || !draft.title.trim() || busy || disabled) return
    const changes: TaskChanges = {
      ...(draft.title !== draft.base.title ? { title: draft.title.trim() } : {}),
      ...(draft.notes !== draft.base.notes ? { notes: draft.notes } : {}),
    }
    setBusy(true)
    setFailure('')
    try {
      // A change of status or date since the draft began only moved the revision on.
      const revision =
        task.title === draft.base.title && task.notes === draft.base.notes ? task.revision : draft.revision
      const stored = await changeTask({ id: task.id, revision }, changes)
      // Text typed while the request ran stays as the next draft, now based on what was just saved.
      setDraft((current) =>
        current === draft || !current
          ? null
          : { ...current, revision: stored.revision, base: { title: stored.title, notes: stored.notes } },
      )
      setSaved(true)
    } catch (cause) {
      const reason = tasks('failed', { reason: extractApiErrorMessage(cause) })
      const newer = await request<Task>(`${TASKS_PATH}/${encodeURIComponent(task.id)}`).catch(() => undefined)
      if (newer && newer.revision !== draft.revision) {
        setDraft((current) =>
          current
            ? { ...current, revision: newer.revision, base: { title: newer.title, notes: newer.notes } }
            : current,
        )
        setFailure(`${reason} ${tasks('saveAgain')}`)
      } else setFailure(reason)
    } finally {
      setBusy(false)
    }
  }

  function keys(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && (event.key === 's' || event.key === 'Enter')) {
      event.preventDefault()
      void save()
    }
  }

  return (
    <form
      className="task-editor"
      onKeyDown={keys}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label>
        <span>{t('taskTitle')}</span>
        <input
          className="task-editor-title"
          value={title}
          maxLength={300}
          required
          readOnly={disabled}
          onChange={(event) => edit({ title: event.target.value })}
        />
      </label>
      <label>
        <span>{t('taskNotes')}</span>
        <textarea
          rows={14}
          value={notes}
          maxLength={20000}
          readOnly={disabled}
          placeholder={t('taskNotesPlaceholder')}
          onChange={(event) => edit({ notes: event.target.value })}
        />
      </label>
      {failure && (
        <p role="alert" className="task-editor-error">
          {failure}
        </p>
      )}
      <div className="task-editor-actions">
        <p role="status">{dirty ? t('taskUnsaved') : saved ? t('taskSaved') : ''}</p>
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setDraft(null)
              setFailure('')
            }}
          >
            {t('taskDiscard')}
          </Button>
        )}
        <Button type="submit" size="sm" disabled={disabled || busy || !dirty || !title.trim()}>
          {t('taskSave')}
        </Button>
      </div>
    </form>
  )
}
