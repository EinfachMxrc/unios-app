// SPDX-License-Identifier: AGPL-3.0-or-later
import { Award } from 'lucide-react'
import { localDate } from '@/api'
import { Empty } from '@/components/State'
import { useT } from '@/i18n/useT'
import type { CourseSummary } from '@/types'
import { MoodleLink } from './MoodleLink'

/** A phone leaves out details Moodle did not state; the table keeps its columns. */
function Value({ label, value }: { label: string; value: string | null }) {
  return (
    <td data-label={label} className={value ? undefined : 'is-empty'}>
      {value ?? '–'}
    </td>
  )
}

/** The course gradebook and exam results, exactly as they were read. Nothing is calculated here. */
export function CourseGrades({ summary, onOpenTask }: { summary: CourseSummary; onOpenTask: (id: number) => void }) {
  const { t } = useT('courses')
  const { course_grade: total, grade_items: items, exam_grades: exams, moodle_grades_url: url } = summary
  if (!total && !items.length && !exams.length)
    return <Empty icon={Award} title={t('noGradesTitle')} text={t('noGradesText')} action={<MoodleLink url={url} />} />
  const tasks = new Set(summary.assignments.map((item) => item.id))
  return (
    <div className="course-grades">
      {(total || exams.length > 0) && (
        <ul className="course-grade-totals">
          {total && (
            <li>
              <span>{t('courseTotal')}</span>
              <strong>{total.grade ?? total.percentage ?? t('noGrade')}</strong>
              <small>
                {[total.grade && total.percentage, total.grade_range && t('gradeRange', { range: total.grade_range })]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </li>
          )}
          {exams.map((exam) => (
            <li key={`${exam.title}-${exam.checked_at}`}>
              <span>{exam.title}</span>
              <strong>{exam.value}</strong>
              <small>{t('examGradeSource')}</small>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <table className="course-grade-table">
          <caption>{t('gradeItemsTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('gradeItem')}</th>
              <th scope="col">{t('gradeLabel')}</th>
              <th scope="col">{t('gradeRangeLabel')}</th>
              <th scope="col">{t('gradePercentage')}</th>
              <th scope="col">{t('gradeWeight')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const name = item.name || t('gradeItemUnnamed')
              const task = item.assignment_id
              return (
                <tr key={item.id}>
                  <th scope="row">
                    {task && tasks.has(task) ? (
                      <button type="button" onClick={() => onOpenTask(task)}>
                        {name}
                      </button>
                    ) : (
                      <span>{name}</span>
                    )}
                    {item.feedback && <p>{item.feedback}</p>}
                    {item.graded_at && <small>{t('gradedAt', { date: localDate(item.graded_at) })}</small>}
                  </th>
                  <td data-label={t('gradeLabel')} className="is-grade">
                    {item.grade ?? '–'}
                  </td>
                  <Value label={t('gradeRangeLabel')} value={item.grade_range} />
                  <Value label={t('gradePercentage')} value={item.percentage} />
                  <Value label={t('gradeWeight')} value={item.weight} />
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="course-source-line">
        {summary.grades_checked_at && <span>{t('checkedAt', { date: localDate(summary.grades_checked_at) })}</span>}
        <MoodleLink url={url} />
      </p>
    </div>
  )
}
