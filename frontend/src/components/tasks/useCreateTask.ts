// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { createTask, type NewTask } from '@/lib/tasks'
import { randomId } from '@/lib/uuid'
import { useWorkspaceState } from '@/lib/workspaceState'

// One object, so an empty draft keeps the same identity between renders.
const EMPTY_DRAFT = { id: '', title: '' }

/**
 * The title being written, kept until the host has it. The id travels with the
 * draft: a retry of the same text reaches the server under the same id, even
 * after leaving the page.
 */
export function useCreateTask(key: string) {
  const { t } = useT('tasks')
  const [draft, setDraft] = useWorkspaceState(key, EMPTY_DRAFT)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  /** Returns the saved title, or null when nothing was saved. */
  async function submit(fields: Omit<NewTask, 'id' | 'title'>): Promise<string | null> {
    const title = draft.title.trim()
    if (!title || busy) return null
    setBusy(true)
    setFailure('')
    const sent = draft.id || randomId()
    if (!draft.id) setDraft({ id: sent, title: draft.title })
    try {
      await createTask({ id: sent, title, ...fields })
      // Anything typed while this was saving is the next task and stays.
      setDraft((current) => (current.id === sent ? EMPTY_DRAFT : current))
      return title
    } catch (cause) {
      setFailure(t('failed', { reason: extractApiErrorMessage(cause) }))
      return null
    } finally {
      setBusy(false)
    }
  }

  return {
    title: draft.title,
    setTitle: (title: string) => setDraft({ id: title ? randomId() : '', title }),
    /** Changed options make it a different task, so it needs a new id. */
    renew: () => setDraft((current) => (current.id ? { ...current, id: randomId() } : current)),
    busy,
    failure,
    submit,
  }
}
