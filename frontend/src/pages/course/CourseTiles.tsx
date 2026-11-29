// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { Award, CalendarClock, ClipboardList, GraduationCap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { dayAndTime, dayOnly, daysUntil, relativeDay } from '@/lib/courseDates'
import type { CourseSummary } from '@/types'
import { groupTasks, type TaskRow } from './taskRows'

function Tile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
  to,
  onClick,
}: {
  icon: typeof Award
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'now' | 'late' | 'quiet'
  to?: string
  onClick?: () => void
}) {
  const content = (
    <>
      <span className="course-fact-label">
        <Icon size={15} aria-hidden="true" />
        {label}
      </span>
      <span className="course-fact-value">{value}</span>
      {hint && <span className="course-fact-hint">{hint}</span>}
    </>
  )
  const props = { className: 'course-fact', 'data-tone': tone }
  if (to)
    return (
      <Link {...props} to={to}>
        {content}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" {...props} onClick={onClick}>
        {content}
      </button>
    )
  return <div {...props}>{content}</div>
}

/** The four questions a course page answers first. */
export function CourseTiles({
  summary,
  rows,
  onShow,
}: {
  summary: CourseSummary
  rows: TaskRow[]
  onShow: (tab: 'tasks' | 'grades') => void
}) {
  const { t } = useT('courses')
  const { next_event: event, next_exam: exam, course_grade: total, exam_grades: exams } = summary
  const todo = groupTasks(rows).find((group) => group.key === 'todo')?.rows ?? []
  const overdue = todo.filter((row) => row.state === 'overdue').length
  const upcoming = todo.find((row) => row.state === 'open' && row.due)
  const examGrade = exams.at(-1)
  const grade = total?.grade ?? total?.percentage ?? examGrade?.value
  return (
    <section className="course-facts" aria-label={t('tilesLabel')}>
      <Tile
        icon={CalendarClock}
        label={t('nextEvent')}
        value={event ? dayAndTime(event.starts_at) : t('noNextEvent')}
        hint={event?.title}
        tone={!event ? 'quiet' : daysUntil(event.starts_at) <= 0 ? 'now' : undefined}
        to={event ? '/deadlines' : undefined}
      />
      <Tile
        icon={GraduationCap}
        label={t('nextExam')}
        value={exam ? relativeDay(exam.exam_at) : t('noNextExam')}
        hint={exam && `${dayOnly(exam.exam_at)} · ${exam.title}`}
        tone={!exam ? 'quiet' : daysUntil(exam.exam_at) <= 14 ? 'now' : undefined}
      />
      <Tile
        icon={ClipboardList}
        label={t('openTasks')}
        value={todo.length ? todo.length : t('nothingOpen')}
        hint={
          overdue
            ? t('progressOverdue', { count: overdue })
            : upcoming?.due
              ? t('nextDue', { when: relativeDay(upcoming.due), title: upcoming.assignment.title })
              : undefined
        }
        tone={overdue ? 'late' : todo.length ? undefined : 'quiet'}
        onClick={() => onShow('tasks')}
      />
      <Tile
        icon={Award}
        label={t('courseGrade')}
        value={grade ?? t('noGrade')}
        hint={
          total?.grade || total?.percentage
            ? [total.grade && total.percentage, total.grade_range && t('gradeRange', { range: total.grade_range })]
                .filter(Boolean)
                .join(' · ') || t('gradeFromMoodle')
            : examGrade?.title
        }
        tone={grade ? undefined : 'quiet'}
        onClick={() => onShow('grades')}
      />
    </section>
  )
}
