// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom'
import { CalendarClock, ChevronRight, GraduationCap } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { dayAndTime, dayOnly, daysUntil, relativeDay } from '@/lib/courseDates'
import { courseHue } from '@/lib/courseHue'
import { courseName } from '@/lib/courseNames'
import { TaskProgress } from '../course/TaskProgress'
import type { CourseCard } from '@/types'

/** One course in the list: what is next, how far its tasks are and when the exam comes. */
export function CourseCardLink({ course }: { course: CourseCard }) {
  const { t } = useT('courses')
  const { next_event: event, next_exam: exam } = course
  return (
    <Link to={`/courses/${course.id}`} className="course-list-row" data-hue={courseHue(course.id)}>
      <span className="course-card-head">
        <strong>{courseName(course)}</strong>
        {!course.is_active && <span className="course-card-flag">{t('inactive')}</span>}
        <ChevronRight className="course-card-arrow" size={16} aria-hidden="true" />
      </span>
      <span className="course-card-line" data-soon={event ? daysUntil(event.starts_at) <= 0 : undefined}>
        <CalendarClock size={15} aria-hidden="true" />
        <span>
          <span className="sr-only">{t('nextEvent')}: </span>
          {event ? (
            <>
              <b>{dayAndTime(event.starts_at)}</b> {event.title}
            </>
          ) : (
            <em>{t('noNextEvent')}</em>
          )}
        </span>
      </span>
      <span className="course-card-line">
        <GraduationCap size={15} aria-hidden="true" />
        <span>
          <span className="sr-only">{t('nextExam')}: </span>
          {exam ? (
            <>
              <b>{dayOnly(exam.exam_at)}</b> {t('examIn', { when: relativeDay(exam.exam_at) })}
            </>
          ) : (
            <em>{t('noNextExam')}</em>
          )}
        </span>
      </span>
      <TaskProgress progress={course.progress} />
    </Link>
  )
}
