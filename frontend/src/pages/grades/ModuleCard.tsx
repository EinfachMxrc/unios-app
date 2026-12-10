// SPDX-License-Identifier: AGPL-3.0-or-later

import { localDate, request } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { courseHue } from '@/lib/courseHue'
import type { CoursesResponse } from '@/types'
import { GRADE_PATHS, statusLabels, trimNumber, type Module } from './model'
import { ModuleForm } from './ModuleForm'
import { Parts } from './Parts'

/** Segments are as wide as each part's share and fill once graded; what is not weighted stays open. */
function WeightBar({ module }: { module: Module }) {
  const { t } = useT('grades')
  const parts = module.components ?? []
  if (!parts.length) return null
  const summary = parts
    .map((part) =>
      part.grade === null
        ? t('barPartOpen', { title: part.title, share: trimNumber(part.share) })
        : t('barPartGraded', { title: part.title, share: trimNumber(part.share), grade: part.grade }),
    )
    .join(', ')
  return (
    <div className="grade-progress">
      <div className="grade-bar" role="img" aria-label={t('barLabel', { parts: summary })}>
        {parts.map((part) => (
          <span
            key={part.id}
            data-graded={part.grade !== null}
            style={{ flexBasis: `${part.share}%` }}
            title={`${part.title} · ${trimNumber(part.share)} %`}
          />
        ))}
      </div>
      <p>
        <span>{t('gradedShare', { share: trimNumber(module.graded_share) })}</span>
        {module.entered_weight !== null && Number(module.entered_weight) > 100 && (
          <span>{t('weightOver', { total: trimNumber(module.entered_weight) })}</span>
        )}
      </p>
    </div>
  )
}

function PortalCourse({ module, courses }: { module: Module; courses: CoursesResponse['courses'] }) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const link = useApiMutation(
    (courseId: number | null) =>
      request(`/api/grades/${module.id}/course`, {
        method: 'POST',
        body: JSON.stringify({ course_id: courseId, expected_revision: module.revision }),
      }),
    { invalidate: GRADE_PATHS },
  )
  return (
    <label className="grade-course-link">
      <span>{t('courseLinkLabel', { title: module.title })}</span>
      <select
        className="native-select"
        value={module.course_id ?? ''}
        disabled={!canWrite || link.pending}
        onChange={(event) => link.mutate(event.target.value ? Number(event.target.value) : null)}
      >
        <option value="">{t('noCourseOption')}</option>
        {courses.map((course) => (
          <option key={course.id} value={course.id}>
            {course.display_name || course.name}
          </option>
        ))}
      </select>
      {link.error && (
        <span role="alert" className="grades-error">
          {link.error}
        </span>
      )}
    </label>
  )
}

/** One module of a semester: result, weighted progress and its graded parts. */
export function ModuleCard({
  module,
  courses,
  editing,
  working,
  onEdit,
  onArchive,
  form,
}: {
  module: Module
  courses: CoursesResponse['courses']
  editing: boolean
  working: boolean
  onEdit: () => void
  onArchive: () => void
  form: { generation: number; semesters: CoursesResponse['semesters']; onDone: () => void }
}) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const labels = statusLabels(t)
  const manual = module.source === 'manual'
  return (
    <article
      className="grade-card"
      data-status={module.status}
      data-archived={!!module.archived_at}
      data-hue={module.course_id === null ? undefined : courseHue(module.course_id)}
    >
      <header className="grade-card-head">
        <div className="grade-card-copy">
          <h3>{module.title}</h3>
          <p className="grade-card-meta">
            {module.course_id !== null && module.course_name && (
              <CourseChip id={module.course_id} name={module.course_name} link />
            )}
            <span>{t('moduleEctsLabel', { ects: module.ects })}</span>
            <span data-status={module.status}>{labels[module.status]}</span>
            <span>{manual ? t('moduleSourceManual') : t('moduleSourcePrimuss')}</span>
            {module.attempt ? <span>{t('attemptShort', { attempt: module.attempt })}</span> : null}
            {module.archived_at ? <span>{t('archivedShort', { date: localDate(module.archived_at) })}</span> : null}
          </p>
        </div>
        <p className="grade-result">
          {module.grade !== null ? (
            <>
              <strong>{module.grade}</strong>
              <span>{t('officialGrade')}</span>
            </>
          ) : module.interim_grade !== null && module.interim_grade !== undefined ? (
            <>
              <strong data-interim="true">{module.interim_grade}</strong>
              <span>{t('interimGrade')}</span>
            </>
          ) : (
            <span>{t('noGradeYet')}</span>
          )}
        </p>
      </header>
      <WeightBar module={module} />
      <Parts module={module} />
      <div className="grades-actions grade-card-actions">
        {manual ? (
          <>
            {!module.archived_at && (
              <Button size="sm" variant="outline" disabled={!canWrite} onClick={onEdit}>
                {t('editButton')}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={!canWrite || working} onClick={onArchive}>
              {module.archived_at ? t('restoreButton') : t('archiveButton')}
            </Button>
          </>
        ) : (
          !module.archived_at && <PortalCourse module={module} courses={courses} />
        )}
      </div>
      {editing && (
        <ModuleForm
          key={`${module.id}-${form.generation}`}
          module={module}
          semesters={form.semesters}
          courses={courses}
          onDone={form.onDone}
        />
      )}
    </article>
  )
}
