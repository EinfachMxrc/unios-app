// SPDX-License-Identifier: AGPL-3.0-or-later

import { AddonWidgetSlot } from '@/addons/AddonWidgetSlot'
import { useApi } from '@/api'
import { ActionFeedback } from '@/components/ActionFeedback'
import { Shell } from '@/components/Shell'
import { Failure, Loading } from '@/components/State'
import { TrashUndo, type Trashed } from '@/components/TrashUndo'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useT } from '@/i18n/useT'
import { useWorkspaceState } from '@/lib/workspaceState'
import { moveToTrash } from '@/lib/trash'
import { beginNewSourceNote, sourceNoteSaveState } from '@/lib/sourceNoteSave'
import type { NoteDetail, NotesResponse } from '@/types'
import type { components } from '@/generated/api'
import { queryClient } from '@/offlineCache'
import { transferPageParentIntent, validPageId } from '@/lib/notePages'
import { ArrowLeft, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { NewNote } from './notes/NewNote'
import { AssignmentNewNote } from './notes/AssignmentNewNote'
import { NoteDocument } from './notes/NoteDocument'
import { DEFAULT_NOTE_SORT, NotesOverview, isNoteSort, type NoteSort } from './notes/NotesOverview'

const NOTE_CODE = /^not-[1-9]\d{0,8}$/i
const RECENT = 3

function invalidateNotes() {
  void queryClient.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === 'api' &&
      typeof query.queryKey[1] === 'string' &&
      /^\/api\/notes(\?|$)/.test(query.queryKey[1]),
  })
}

/** `?id=NOT-12` is a valid link; the page then continues with the note's own identity. */
function useNoteCode(requested: string | null) {
  const [params, setParams] = useSearchParams()
  const code = requested && NOTE_CODE.test(requested) ? requested.toUpperCase() : null
  const { data, error } = useApi<components['schemas']['EntryView']>(`/api/entries/${code}`, { enabled: !!code })
  const resolved = code && data?.code === code ? data.id : null
  useEffect(() => {
    if (!resolved) return
    const next = new URLSearchParams(params)
    next.set('id', resolved)
    setParams(next, { replace: true })
  }, [resolved, params, setParams])
  return { code, error: code ? error : null }
}

export function NotesPage() {
  const { t } = useT('notes')
  const { t: trash } = useT('trash')
  const [params, setParams] = useSearchParams()
  const requestedId = params.get('id')
  const entry = useNoteCode(requestedId)
  const selectedId = entry.code ? null : requestedId
  const newMode = params.has('new')
  const isDocument = !!requestedId || newMode
  const requestedParent = params.get('parent_id')
  const parentId = newMode && validPageId(requestedParent) ? requestedParent : undefined
  const {
    data: parent,
    error: parentError,
    loading: parentLoading,
  } = useApi<{ title: string }>(`/api/notes/${parentId ?? ''}/peek`, { enabled: !!parentId })
  const courseId = Number(params.get('course_id')) || null
  const resourceId = Number(params.get('resource_id')) || null
  const assignmentId = Number(params.get('assignment_id')) || null
  const revision = Number(params.get('revision')) || null
  const scope = `notes:${courseId ?? 'all'}`
  const [offset, setOffset] = useWorkspaceState(`${scope}:offset`, 0)
  const [query, setQuery] = useWorkspaceState(`${scope}:query`, '')
  const [sort, setSort] = useWorkspaceState<NoteSort>('notes:sort', DEFAULT_NOTE_SORT, { valid: isNoteSort })
  const settledQuery = useDebouncedValue(query)
  const listParams = new URLSearchParams()
  if (courseId) listParams.set('course_id', String(courseId))
  if (offset) listParams.set('offset', String(offset))
  if (settledQuery) listParams.set('q', settledQuery)
  if (sort.key !== DEFAULT_NOTE_SORT.key || sort.order !== DEFAULT_NOTE_SORT.order) {
    listParams.set('sort', sort.key)
    listParams.set('order', sort.order)
  }
  const { data, loading, error, updatedAt, reload } = useApi<NotesResponse>(
    `/api/notes${listParams.size ? `?${listParams}` : ''}`,
    { retainScope: scope },
  )
  const recent = useApi<NotesResponse>(`/api/notes?limit=${RECENT}${courseId ? `&course_id=${courseId}` : ''}`, {
    enabled: !isDocument,
  })
  const canWrite = useWritableHost()
  const [feedback, setFeedback] = useState('')
  const [trashed, setTrashed] = useState<Trashed | null>(null)
  const [trashError, setTrashError] = useState('')
  const [newIntent, setNewIntent] = useState(0)
  /** The current address without anything that belongs to one particular page. */
  function listAddress() {
    const next = new URLSearchParams(params)
    for (const key of ['id', 'new', 'revision', 'title', 'resource_id', 'assignment_id', 'parent_id']) next.delete(key)
    return next
  }
  function hrefFor(id: string) {
    const next = listAddress()
    next.set('id', id)
    return `/notes?${next}`
  }
  function choose(id: string) {
    setFeedback('')
    const next = listAddress()
    next.set('id', id)
    setParams(next)
  }
  function chooseCourse(value: number | null) {
    setFeedback('')
    const next = listAddress()
    if (value) next.set('course_id', String(value))
    else next.delete('course_id')
    setParams(next)
  }
  function chooseRevision(value: number | null) {
    setFeedback('')
    const next = new URLSearchParams(params)
    if (value) next.set('revision', String(value))
    else next.delete('revision')
    setParams(next)
  }
  function openNew() {
    setFeedback('')
    // This user action starts a distinct free document. Pending writes and
    // untransferred RAM text remain recoverable instead of being discarded.
    for (const course of data?.courses ?? []) {
      if (sourceNoteSaveState(course.id, null).phase === 'saved') beginNewSourceNote(course.id, null)
    }
    setNewIntent((value) => value + 1)
    const next = listAddress()
    next.set('new', '1')
    setParams(next)
  }
  function refresh() {
    reload()
    invalidateNotes()
  }
  function created(id: string) {
    const course = queryClient.getQueryData<NoteDetail>(['api', `/api/notes/${id}`])?.note.course_id
    if (course) transferPageParentIntent(course, id)
    refresh()
    choose(id)
    setFeedback(t('noteCreatedMessage'))
  }
  async function trashNote(id: string, title: string) {
    setFeedback('')
    setTrashError('')
    try {
      await moveToTrash('note', id)
    } catch (cause) {
      setTrashError(trash('failed', { reason: extractApiErrorMessage(cause) }))
      return
    }
    setTrashed({ kind: 'note', id, title })
    setParams(listAddress())
    refresh()
  }
  return (
    <Shell
      title={t('pageTitle')}
      eyebrow={t('pageEyebrow')}
      cachedAt={updatedAt}
      actions={
        <div className="page-actions">
          {isDocument && (
            <Link className="subtle-link note-back-link" to={listAddress().size ? `/notes?${listAddress()}` : '/notes'}>
              <ArrowLeft size={14} aria-hidden="true" /> {t('overview.allNotes')}
            </Link>
          )}
          {courseId && (
            <Link className="subtle-link" to={`/courses/${courseId}`}>
              {t('backToCourses')}
            </Link>
          )}
          {!isDocument && (
            <Link className="subtle-link" to="/inbox">
              {t('captureInbox')}
            </Link>
          )}
          {canWrite && (
            <Button size="sm" onClick={openNew}>
              <Plus size={16} /> {t('newNoteButton')}
            </Button>
          )}
        </div>
      }
    >
      {feedback && <ActionFeedback tone="success" message={feedback} />}
      {trashError && <ActionFeedback tone="error" message={trashError} />}
      {trashed && (
        <TrashUndo
          item={trashed}
          onDismiss={() => setTrashed(null)}
          onRestored={(item) => {
            setTrashed(null)
            refresh()
            choose(item.id)
          }}
        />
      )}
      {parentId && parent && (
        <p className="note-parent-context">
          {t('pages.newChildOf')} <Link to={`/notes?id=${parentId}`}>{parent.title}</Link>
        </p>
      )}
      {!isDocument ? (
        <NotesOverview
          data={data ?? undefined}
          recent={recent.data?.notes ?? []}
          loading={loading}
          error={error}
          query={query}
          courseId={courseId}
          sort={sort}
          canWrite={canWrite}
          onQuery={(value) => {
            setOffset(0)
            setQuery(value)
          }}
          onCourse={chooseCourse}
          onSort={(next) => {
            setOffset(0)
            setSort(next)
          }}
          onPage={setOffset}
          onChoose={choose}
          onNew={openNew}
          hrefFor={hrefFor}
        />
      ) : (
        <div className="notes-layout">
          {entry.code ? (
            entry.error ? (
              <Failure message={entry.error} />
            ) : (
              <Loading />
            )
          ) : parentId && parentError ? (
            <Failure message={parentError} />
          ) : parentId && parentLoading && !parent ? (
            <Loading />
          ) : selectedId && !newMode ? (
            <NoteDocument
              key={selectedId}
              id={selectedId}
              revision={revision}
              onRevision={chooseRevision}
              onEditing={() => setFeedback('')}
              onSaved={refresh}
              onTrash={(title) => void trashNote(selectedId, title)}
            />
          ) : error && !data ? (
            <Failure message={error} />
          ) : !data ? (
            <Loading />
          ) : assignmentId && courseId ? (
            <AssignmentNewNote
              key={`assignment-${courseId}-${assignmentId}-${newIntent}`}
              data={data}
              courseId={courseId}
              assignmentId={assignmentId}
              onCreated={created}
            />
          ) : (
            <NewNote
              key={`${courseId}-${resourceId}-${params.get('title') ?? ''}-${newIntent}`}
              data={data}
              courseId={courseId}
              resourceId={resourceId}
              suggestedTitle={params.get('title') ?? ''}
              parentId={parentId}
              onCreated={created}
              focusTitle
            />
          )}
        </div>
      )}
      <AddonWidgetSlot slot="note.toolbar" />
    </Shell>
  )
}
