// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { request, useApi } from '@/api'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { calendarInput, calendarInputInstant } from '@/lib/calendarEditing'
import {
  changeExam,
  createExam,
  EXAM_STATUSES,
  EXAMS_ARCHIVE_PATH,
  setExamArchived,
  type Exam,
  type ExamChanges,
  type ExamsResponse,
  type ExamStatus,
} from '@/lib/exams'
import { randomId } from '@/lib/uuid'
import type { CoursesResponse } from '@/types'

const DEFAULT_TIME = '09:00'

type Draft = { title: string; day: string; time: string; course: string; location: string; status: ExamStatus }

function draftFor(exam: Exam | null, courseId: number | null): Draft {
  const local = exam?.exam_at ? calendarInput(exam.exam_at) : ''
  return {
    title: exam?.title ?? '',
    day: local.slice(0, 10),
    time: local.slice(11) || DEFAULT_TIME,
    course: String(exam?.course_id ?? courseId ?? ''),
    location: exam?.location ?? '',
    status: exam?.status ?? 'upcoming',
  }
}

/** Creates an exam, or edits one. Title and date of a portal exam stay with the portal. */
export function ExamDialog({
  exam,
  courseId = null,
  disabled,
  onClose,
  onSaved,
}: {
  exam: Exam | null
  courseId?: number | null
  disabled: boolean
  onClose: () => void
  onSaved: (exam: Exam) => void
}) {
  const { t } = useT('exams')
  const { data: courses } = useApi<CoursesResponse>('/api/courses?all_semesters=true')
  // The revision the draft was opened with: a later save elsewhere must surface as a conflict.
  const [opened] = useState(exam)
  const [revision, setRevision] = useState(exam?.revision ?? 0)
  const [requestId] = useState(randomId)
  const [initial] = useState(() => draftFor(exam, courseId))
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const fromPortal = !!opened && opened.source !== 'manual'
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  function changes(): ExamChanges | null {
    const moment = draft.day ? calendarInputInstant(`${draft.day}T${draft.time || DEFAULT_TIME}`) : null
    if (draft.day && !moment) return null
    const next: ExamChanges = {
      course_id: draft.course ? Number(draft.course) : null,
      location: draft.location.trim() || null,
      status: draft.status,
    }
    // Only edited fields travel, so a save never undoes what changed elsewhere meanwhile.
    if (opened) {
      if (draft.course === initial.course) delete next.course_id
      if (draft.location === initial.location) delete next.location
      if (draft.status === initial.status) delete next.status
    }
    if (!fromPortal) {
      if (!opened || draft.title !== initial.title) next.title = draft.title.trim()
      if (!opened || draft.day !== initial.day || draft.time !== initial.time) next.exam_at = moment
    }
    return next
  }

  async function run(action: () => Promise<Exam>) {
    setBusy(true)
    setFailure('')
    try {
      onSaved(await action())
    } catch (cause) {
      const reason = t('failed', { reason: extractApiErrorMessage(cause) })
      const newer = opened
        ? await request<ExamsResponse>(EXAMS_ARCHIVE_PATH)
            .then((list) => list.exams.find((item) => item.id === opened.id))
            .catch(() => undefined)
        : undefined
      if (newer && newer.revision !== revision) {
        setRevision(newer.revision)
        setFailure(`${reason} ${t('saveAgain')}`)
      } else setFailure(reason)
    } finally {
      setBusy(false)
    }
  }

  function save() {
    const next = changes()
    if (!next) return setFailure(t('timeInvalid'))
    if (opened && !Object.keys(next).length) return onClose()
    void run(() =>
      opened
        ? changeExam({ id: opened.id, revision }, next)
        : createExam({ ...next, id: requestId, title: draft.title.trim() }),
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent className="exam-dialog">
        <DialogTitle>{opened ? t('editTitle') : t('createTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialogDescription')}</DialogDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <label className="exam-field exam-field-wide">
            <span>{t('titleLabel')}</span>
            <input
              value={draft.title}
              maxLength={500}
              required
              autoFocus={!fromPortal}
              disabled={fromPortal}
              onChange={(event) => set('title', event.target.value)}
            />
          </label>
          <label className="exam-field">
            <span>{t('dateLabel')}</span>
            <input
              type="date"
              value={draft.day}
              disabled={fromPortal}
              onChange={(event) => set('day', event.target.value)}
            />
          </label>
          <label className="exam-field">
            <span>{t('timeLabel')}</span>
            <input
              type="time"
              value={draft.time}
              disabled={fromPortal || !draft.day}
              onChange={(event) => set('time', event.target.value)}
            />
          </label>
          {fromPortal && <p className="exam-hint exam-field-wide">{t('portalHint')}</p>}
          <label className="exam-field exam-field-wide">
            <span>{t('courseLabel')}</span>
            <select value={draft.course} onChange={(event) => set('course', event.target.value)}>
              <option value="">{t('noCourse')}</option>
              {courses?.courses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.display_name || item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="exam-field">
            <span>{t('locationLabel')}</span>
            <input value={draft.location} maxLength={200} onChange={(event) => set('location', event.target.value)} />
          </label>
          <label className="exam-field">
            <span>{t('statusFieldLabel')}</span>
            <select value={draft.status} onChange={(event) => set('status', event.target.value as ExamStatus)}>
              {EXAM_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`status_${value}`)}
                </option>
              ))}
            </select>
          </label>
          {failure && (
            <p role="alert" className="exam-error exam-field-wide">
              {failure}
            </p>
          )}
          <div className="exam-dialog-actions exam-field-wide">
            {opened?.source === 'manual' && (
              <Button
                type="button"
                variant="ghost"
                disabled={disabled || busy}
                onClick={() => void run(() => setExamArchived({ id: opened.id, revision }, true))}
              >
                {t('archive')}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={disabled || busy || !draft.title.trim()}>
              {busy ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
