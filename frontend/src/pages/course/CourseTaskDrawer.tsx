// SPDX-License-Identifier: AGPL-3.0-or-later
import { PinButton } from '@/components/PinButton'
import { Clock3 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { localDate } from '@/api'
import { AssessmentQuestion } from '@/components/AssessmentQuestion'
import { AssignmentDeadline } from '@/components/AssignmentDeadline'
import { EntityProperties } from '@/components/EntityProperties'
import { SubmissionStatus } from '@/components/status/SubmissionStatus'
import { SubmissionCheck } from '@/components/SubmissionCheck'
import { TaskPeekDrawer } from '@/components/TaskPeekDrawer'
import { useT } from '@/i18n/useT'
import { courseName } from '@/lib/courseNames'
import { beginNewFreeNote } from '@/lib/sourceNoteSave'
import type { CourseDetail } from '@/types'
import { statusLabel, type TaskRow } from './taskRows'
import { MoodleLink } from './MoodleLink'
import { TaskAttachments } from './TaskAttachments'

/** Everything about one task beside the list it was opened from. */
export function CourseTaskDrawer({
  course,
  row,
  canWrite,
  onSaved,
  onClose,
}: {
  course: CourseDetail['course']
  row: TaskRow
  canWrite: boolean
  onSaved: () => void
  onClose: () => void
}) {
  const { t } = useT('courses')
  const { assignment, extra } = row
  const submission = extra?.submission
  const status = statusLabel(row)
  return (
    <TaskPeekDrawer
      target={{ kind: 'assignment', id: assignment.id }}
      onClose={onClose}
      detail={
        <div className="course-assignment-detail">
          <PinButton kind="assignment" id={assignment.id} showLabel />
          <h2>{assignment.title}</h2>
          <SubmissionStatus
            assignmentId={assignment.id}
            courseId={course.id}
            removed={assignment.removed_upstream}
          />
          <p className="course-assignment-course">{courseName(course)}</p>
          <div className="course-assignment-date">
            <Clock3 size={18} aria-hidden="true" />
            <strong>{assignment.due_at ? localDate(assignment.due_at) : t('noDeadline')}</strong>
          </div>
          <div className="course-deadline-tools">
            <AssignmentDeadline
              key={`${assignment.id}-${assignment.due_at}`}
              item={assignment}
              onSaved={onSaved}
              showDescription={false}
            />
          </div>
          {extra && (submission || extra.grade || extra.feedback) && (
            <section className="course-assignment-result" aria-label={t('resultTitle')}>
              <h3>{t('resultTitle')}</h3>
              <dl>
                {status && (
                  <div>
                    <dt>{t('submissionLabel')}</dt>
                    <dd>
                      <span className="course-status" data-tone={status.tone}>
                        {t(status.key)}
                      </span>
                      {submission?.submitted_at && ` ${localDate(submission.submitted_at)}`}
                    </dd>
                  </div>
                )}
                {submission?.extension_at && (
                  <div>
                    <dt>{t('extensionLabel')}</dt>
                    <dd>{localDate(submission.extension_at)}</dd>
                  </div>
                )}
                {extra.grade && (
                  <div>
                    <dt>{t('gradeLabel')}</dt>
                    <dd className="course-assignment-grade">{extra.grade}</dd>
                  </div>
                )}
              </dl>
              {extra.feedback && (
                <blockquote>
                  <strong>{t('feedbackLabel')}</strong>
                  <p>{extra.feedback}</p>
                </blockquote>
              )}
              {submission && <small>{t('checkedAt', { date: localDate(submission.checked_at) })}</small>}
            </section>
          )}
          {assignment.description && (
            <section className="course-assignment-body">
              <h3>{t('assignmentText')}</h3>
              <AssessmentQuestion text={assignment.description} />
            </section>
          )}
          <TaskAttachments files={extra?.attachments ?? []} />
          <div className="course-assignment-links">
            {canWrite && !assignment.removed_upstream && (
              <Link
                className="subtle-link"
                to={`/notes?new=1&course_id=${course.id}&assignment_id=${assignment.id}`}
                onClick={() => beginNewFreeNote(course.id)}
              >
                {t('workInApp')}
              </Link>
            )}
            <MoodleLink url={assignment.url} className="course-source-link" />
          </div>
          {course.source === 'moodle' && !assignment.removed_upstream && assignment.delivery !== 'in_person' && (
            <SubmissionCheck assignmentId={assignment.id} />
          )}
          <EntityProperties
            title={t('assignmentDetailsTitle')}
            rows={[
              { label: t('courseLabel'), value: course.name },
              { label: t('dueLabel'), value: assignment.due_at ? localDate(assignment.due_at) : t('noDeadline') },
              { label: t('moodleLabel'), value: assignment.removed_upstream ? t('moodleRemoved') : t('moodlePresent') },
            ]}
            metadata={{ kind: 'assignment', id: String(assignment.id) }}
            activity={{ kind: 'assignment', id: String(assignment.id) }}
          />
        </div>
      }
    />
  )
}
