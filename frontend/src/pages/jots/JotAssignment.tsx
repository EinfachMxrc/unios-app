// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { request } from '@/api'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { setJotIncorporated, transferJotToNote } from '@/lib/jotNoteTransfer'
import { queryClient } from '@/offlineCache'
import type { Jot, JotsResponse } from '@/types'
import { invalidateJots, invalidateNoteReads } from './jotQueries'
import type { useJotOperation } from './useJotOperation'

export type Incorporated = { jot: Jot; noteId: string; noteTitle: string }

/** Course and note of a quick note, and adding its text to an existing note. */
export function JotAssignment({
  jot,
  data,
  canWrite,
  operation,
  onIncorporated,
}: {
  jot: Jot
  data: JotsResponse
  canWrite: boolean
  operation: ReturnType<typeof useJotOperation>
  onIncorporated: (result: Incorporated) => void
}) {
  const { t } = useT('jots')
  const [courseId, setCourseId] = useState(jot.course_id?.toString() ?? '')
  const [noteId, setNoteId] = useState(jot.note_id ?? '')
  const [result, setResult] = useState<{ noteId: string; alreadyLinked: boolean } | null>(null)
  const changed = courseId !== (jot.course_id?.toString() ?? '') || noteId !== (jot.note_id ?? '')
  const save = useApiMutation(
    (assignment: { course_id: number | null; note_id: string | null }) =>
      request(`/api/jots/${jot.id}/assignment`, { method: 'PATCH', body: JSON.stringify(assignment) }),
    { onSuccess: invalidateJots },
  )
  const busy = save.pending || operation.busy
  async function assign() {
    if (!canWrite || busy || !changed) return
    try {
      await save.mutateAsync({ course_id: courseId ? Number(courseId) : null, note_id: noteId || null })
    } catch {
      /* useApiMutation displays the failure. */
    }
  }
  function transfer() {
    if (!canWrite || save.pending || !noteId || !courseId) return
    setResult(null)
    void operation.run(async (signal) => {
      const done = await transferJotToNote(jot, noteId, Number(courseId), t('originalJotLabel'), signal)
      if (signal.aborted) return
      queryClient.setQueryData(['api', `/api/notes/${noteId}`], done.detail)
      invalidateNoteReads()
      setResult({ noteId, alreadyLinked: done.alreadyLinked })
      await setJotIncorporated(jot.id, noteId, signal)
      onIncorporated({ jot, noteId, noteTitle: done.detail.note.title })
      invalidateJots()
    })
  }
  return (
    <div className="jot-panel" id={`jot-assignment-${jot.id}`}>
      <p className="muted-text text-sm">{t('assignmentHint')}</p>
      <div className="jot-assignment">
        <select
          className="native-select"
          aria-label={t('courseForAria', { body: jot.body })}
          value={courseId}
          disabled={!canWrite || busy}
          onChange={(event) => {
            setCourseId(event.target.value)
            setNoteId('')
          }}
        >
          <option value="">{t('noCourseOption')}</option>
          {data.courses.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          className="native-select"
          aria-label={t('noteForAria', { body: jot.body })}
          value={noteId}
          disabled={!canWrite || busy || !courseId}
          onChange={(event) => setNoteId(event.target.value)}
        >
          <option value="">{t('noNoteOption')}</option>
          {data.notes
            .filter((item) => item.course_id.toString() === courseId)
            .map((item) => (
              <option value={item.id} key={item.id}>
                {item.title}
              </option>
            ))}
        </select>
        <Button type="button" variant="outline" disabled={!canWrite || busy || !changed} onClick={() => void assign()}>
          {t('assignButton')}
        </Button>
        <Button type="button" disabled={!canWrite || busy || !noteId || !courseId} onClick={transfer}>
          {operation.busy ? t('transferPending') : t('transferButton')}
        </Button>
      </div>
      <p className="muted-text text-sm">{t('transferHint')}</p>
      {save.error && (
        <p role="alert" className="text-destructive">
          {save.error}
        </p>
      )}
      {result && (
        <p role="status" className="muted-text">
          {result.alreadyLinked ? t('alreadyLinked') : t('transferSucceeded')}{' '}
          <Link to={`/notes?id=${result.noteId}`}>{t('openTransferredNote')}</Link>
        </p>
      )}
    </div>
  )
}
