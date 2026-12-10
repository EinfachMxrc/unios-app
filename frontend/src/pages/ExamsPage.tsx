// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CalendarCheck2, Plus } from 'lucide-react'
import { useApi } from '@/api'
import { LearningTabs } from '@/components/LearningTabs'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import {
  EXAM_DEPENDENTS,
  EXAMS_ARCHIVE_PATH,
  EXAMS_PATH,
  setExamArchived,
  timeline,
  type Exam,
  type ExamsResponse,
} from '@/lib/exams'
import { queryClient } from '@/offlineCache'
import { usePreferences } from '@/preferences'
import { ExamDialog } from './exams/ExamDialog'
import { ExamCard } from './exams/ExamCard'
import { ExamTimeline } from './exams/ExamTimeline'
import './ExamsPage.css'

const TYPING = 'input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"]'

/** "C" opens the new-exam form, unless someone is typing or a dialog is open. */
function useCreateKey(enabled: boolean, open: () => void) {
  useEffect(() => {
    if (!enabled) return
    const handle = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'c' || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest(TYPING)) return
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return
      event.preventDefault()
      open()
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [enabled, open])
}

function refresh() {
  EXAM_DEPENDENTS.forEach((path) => void queryClient.invalidateQueries({ queryKey: ['api', path] }))
}

export function ExamsPage() {
  const { t } = useT('exams')
  const canWrite = useWritableHost()
  const preferences = usePreferences()
  const [params, setParams] = useSearchParams()
  const focusId = Number(/^#exam-(\d+)$/.exec(useLocation().hash)?.[1]) || null
  const courseId = Number(params.get('course')) || null
  const [showArchived, setShowArchived] = useState(false)
  const { data, error, loading, updatedAt } = useApi<ExamsResponse>(showArchived ? EXAMS_ARCHIVE_PATH : EXAMS_PATH)
  const [editing, setEditing] = useState<Exam | 'new' | null>(null)
  const restore = useApiMutation((exam: Exam) => setExamArchived(exam, false), { invalidate: EXAM_DEPENDENTS })
  const openNew = useCallback(() => setEditing('new'), [])
  useCreateKey(canWrite, openNew)

  const exams = data?.exams ?? []
  const groups = timeline(exams, courseId)
  const courses = new Map(
    exams.flatMap((exam) => (exam.course_id === null ? [] : [[exam.course_id, exam.course_name ?? ''] as const])),
  )
  const nextId =
    courseId === null ? (data?.next_exam_id ?? null) : (groups.ahead.find((exam) => exam.status !== 'done')?.id ?? null)
  const shown = groups.past.length + groups.ahead.length + groups.undated.length
  const shared = { disabled: !canWrite, focusId, onEdit: setEditing }

  return (
    <Shell
      title={t('pageTitle')}
      description={t('pageDescription')}
      cachedAt={updatedAt ?? 0}
      actions={
        <Button disabled={!canWrite} title={t('newExamHint')} aria-keyshortcuts="c" onClick={openNew}>
          <Plus size={15} aria-hidden="true" /> {t('newExam')}
        </Button>
      }
    >
      <div className="exams">
        {preferences.modules.courses && <LearningTabs />}
        <div className="exams-bar">
          <label>
            <span className="sr-only">{t('courseFilterLabel')}</span>
            <select
              className="native-select"
              value={courseId ?? ''}
              onChange={(event) =>
                setParams(event.target.value ? { course: event.target.value } : {}, { replace: true })
              }
            >
              <option value="">{t('allCourses')}</option>
              {[...courses].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" size="sm" aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? t('hideArchived') : t('showArchived')}
          </Button>
          <span className="exams-links">
            {preferences.modules.courses && (
              <Link className="subtle-link" to="/assessment">
                {t('practiceLink')}
              </Link>
            )}
            {preferences.modules.grades && (
              <Link className="subtle-link" to="/grades">
                {t('gradesLink')}
              </Link>
            )}
          </span>
        </div>
        {error && <Failure message={error} />}
        {restore.error && <Failure message={t('failed', { reason: restore.error })} />}
        {loading && !data && <Loading variant="rows" />}
        {data && !shown && (
          <Empty
            icon={CalendarCheck2}
            title={courseId === null ? t('emptyTitle') : t('noMatchTitle')}
            text={courseId === null ? t('emptyText') : t('noMatchText')}
            action={
              <Button disabled={!canWrite} variant="outline" onClick={openNew}>
                {t('newExam')}
              </Button>
            }
          />
        )}
        {data && groups.past.length + groups.ahead.length > 0 && (
          <ExamTimeline key={courseId ?? 'all'} groups={groups} nextId={nextId} today={data.today} {...shared} />
        )}
        {groups.undated.length > 0 && (
          <section className="exam-loose" aria-labelledby="exams-undated">
            <h2 id="exams-undated">{t('undatedHeading')}</h2>
            {groups.undated.map((exam) => (
              <ExamCard
                key={exam.id}
                exam={exam}
                kind="ahead"
                disabled={!canWrite}
                focused={exam.id === focusId}
                onEdit={setEditing}
              />
            ))}
          </section>
        )}
        {showArchived && groups.archived.length > 0 && (
          <section className="exam-loose" aria-labelledby="exams-archive">
            <h2 id="exams-archive">{t('archivedHeading')}</h2>
            <ul className="exam-archive">
              {groups.archived.map((exam) => (
                <li key={exam.id}>
                  <strong>{exam.title}</strong>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={t('restoreFor', { title: exam.title })}
                    disabled={!canWrite || restore.pending}
                    onClick={() => restore.mutate(exam)}
                  >
                    {t('restore')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {editing !== null && (
        <ExamDialog
          exam={editing === 'new' ? null : editing}
          courseId={courseId}
          disabled={!canWrite}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}
    </Shell>
  )
}
