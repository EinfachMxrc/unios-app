// SPDX-License-Identifier: AGPL-3.0-or-later
import { PinButton } from '@/components/PinButton'

import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  FilePlus2,
  Lightbulb,
  Link2,
  MessageCircleQuestion,
  RotateCcw,
  SlidersHorizontal,
  SquareCheckBig,
  Trash2,
} from 'lucide-react'
import { localDate } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { EntryCode } from '@/components/EntryCode'
import { LinkedItems } from '@/components/LinkedItems'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { createNoteFromJot, jotNoteTitle, setJotIncorporated } from '@/lib/jotNoteTransfer'
import { relativeTime } from '@/lib/relativeTime'
import type { Jot, JotsResponse } from '@/types'
import { JotAssignment, type Incorporated } from './JotAssignment'
import { invalidateJots, invalidateNoteReads, jotName } from './jotQueries'
import { useJotOperation } from './useJotOperation'

const icons = { thought: Lightbulb, question: MessageCircleQuestion, todo: SquareCheckBig }

export function useKindLabels(): Record<Jot['kind'], string> {
  const { t } = useT('jots')
  return { thought: t('kindThought'), question: t('kindQuestion'), todo: t('kindTodo') }
}

/** A note needs a course; a quick note without one asks for it first. */
function CourseChoice({
  jot,
  data,
  disabled,
  onChoose,
  onCancel,
}: {
  jot: Jot
  data: JotsResponse
  disabled: boolean
  onChoose: (courseId: number) => void
  onCancel: () => void
}) {
  const { t } = useT('jots')
  const [courseId, setCourseId] = useState('')
  return (
    <form
      className="jot-panel jot-course-choice"
      onSubmit={(event) => {
        event.preventDefault()
        if (courseId) onChoose(Number(courseId))
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
      }}
    >
      <select
        autoFocus
        required
        className="native-select"
        aria-label={t('incorporateCourseAria', { body: jotName(jot) })}
        value={courseId}
        disabled={disabled}
        onChange={(event) => setCourseId(event.target.value)}
      >
        <option value="">{t('incorporateCoursePlaceholder')}</option>
        {data.courses.map((item) => (
          <option value={item.id} key={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={disabled || !courseId}>
        {t('createNoteHere')}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        {t('cancelButton')}
      </Button>
    </form>
  )
}

export function JotRow({
  jot,
  data,
  canWrite,
  onTrash,
  onIncorporated,
}: {
  jot: Jot
  data: JotsResponse
  canWrite: boolean
  onTrash: (jot: Jot) => void
  onIncorporated: (result: Incorporated) => void
}) {
  const { t: trash } = useT('trash')
  const { t } = useT('jots')
  const labels = useKindLabels()
  const operation = useJotOperation()
  const [panel, setPanel] = useState<'assignment' | 'course' | null>(null)
  const [showLinks, setShowLinks] = useState(false)
  const Icon = icons[jot.kind]
  const course = data.courses.find((item) => item.id === jot.course_id)
  const note = data.notes.find((item) => item.id === jot.note_id)
  const done = !!jot.incorporated_at
  const target = data.notes.find((item) => item.id === jot.incorporated_note_id)

  function createNote(courseId: number) {
    void operation.run(async (signal) => {
      const title = jotNoteTitle(jot.body, t('newNoteTitle'))
      const { detail } = await createNoteFromJot(jot, courseId, title, t('originalJotLabel'), signal)
      invalidateNoteReads()
      await setJotIncorporated(jot.id, detail.note.id, signal)
      setPanel(null)
      onIncorporated({ jot, noteId: detail.note.id, noteTitle: detail.note.title })
      invalidateJots()
    })
  }
  function incorporate() {
    if (jot.course_id) createNote(jot.course_id)
    else setPanel('course')
  }
  function reopen() {
    void operation.run(async (signal) => {
      await setJotIncorporated(jot.id, null, signal)
      invalidateJots()
    })
  }
  return (
    <article className={`jot-row ${done ? 'is-incorporated' : ''}`} id={`jot-${jot.id}`} data-entry={`jot:${jot.id}`} data-entry-title={jot.body} tabIndex={-1}>
      <span className="jot-kind" title={labels[jot.kind]} aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="jot-main">
        <p className="jot-body">{jot.body}</p>
        <div className="jot-meta">
          {jot.code && <EntryCode code={jot.code} />}
          <span>{labels[jot.kind]}</span>
          <time dateTime={jot.created_at} title={localDate(jot.created_at)}>
            {relativeTime(jot.created_at)}
          </time>
          {course && <CourseChip id={course.id} name={course.name} />}
          {note && note.id !== target?.id && <Link to={`/notes?id=${note.id}`}>{note.title}</Link>}
          {jot.task_id && jot.task_course_id && (
            <Link to={`/courses/${jot.task_course_id}#assignment-${jot.task_id}`}>{t('openTaskInCourse')}</Link>
          )}
        </div>
        {done && (
          <p className="jot-done">
            <CheckCircle2 size={14} aria-hidden="true" />
            {target ? (
              <span>
                {t('incorporatedInto')} <Link to={`/notes?id=${target.id}`}>{target.title}</Link>
                {target.code && <small>{target.code}</small>}
              </span>
            ) : (
              <span>
                {t('incorporatedNoteGone')} <Link to="/trash">{trash('openTrash')}</Link>
              </span>
            )}
          </p>
        )}
        {operation.error && (
          <p role="alert" className="text-destructive text-sm">
            {operation.error}
          </p>
        )}
        {panel === 'course' && canWrite && (
          <CourseChoice
            jot={jot}
            data={data}
            disabled={operation.busy}
            onChoose={createNote}
            onCancel={() => setPanel(null)}
          />
        )}
        {panel === 'assignment' && (
          <JotAssignment
            jot={jot}
            data={data}
            canWrite={canWrite}
            operation={operation}
            onIncorporated={onIncorporated}
          />
        )}
        <PinButton kind="jot" id={jot.id} />
        {showLinks && <LinkedItems kind="jot" id={jot.id} />}
      </div>
      <div className="jot-actions">
        {done ? (
          <Button type="button" size="sm" variant="ghost" disabled={!canWrite || operation.busy} onClick={reopen}>
            <RotateCcw size={14} aria-hidden="true" /> {t('reopenButton')}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={t('incorporateAria', { body: jotName(jot) })}
            title={t('incorporateHint')}
            disabled={!canWrite || operation.busy}
            onClick={incorporate}
          >
            <FilePlus2 size={14} aria-hidden="true" />
            {operation.busy ? t('incorporatePending') : t('incorporateButton')}
          </Button>
        )}
        <div className="jot-tools">
          <button
            type="button"
            aria-label={panel === 'assignment' ? t('hideAssignment') : t('showAssignment')}
            title={panel === 'assignment' ? t('hideAssignment') : t('showAssignment')}
            aria-expanded={panel === 'assignment'}
            aria-controls={`jot-assignment-${jot.id}`}
            onClick={() => setPanel(panel === 'assignment' ? null : 'assignment')}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={showLinks ? t('closeLinksButton') : t('showLinksButton')}
            title={showLinks ? t('closeLinksButton') : t('showLinksButton')}
            aria-expanded={showLinks}
            onClick={() => setShowLinks(!showLinks)}
          >
            <Link2 size={15} aria-hidden="true" />
          </button>
          {canWrite && (
            <button
              type="button"
              className="jot-trash"
              aria-label={trash('moveToTrashLabel', { title: jotName(jot) })}
              title={trash('moveToTrash')}
              onClick={() => onTrash(jot)}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
