// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { CourseChip } from '@/components/CourseChip'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { Band, Course } from './model'

/** A semester as one fold: its average on the band, its modules inside. */
export function SemesterBand({
  band,
  initiallyOpen,
  onAdd,
  children,
}: {
  band: Band
  initiallyOpen: boolean
  onAdd: (course: Course) => void
  children: ReactNode
}) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const [open, setOpen] = useWorkspaceState(`grades:semester:${band.id ?? 'none'}`, initiallyOpen)
  const semester = band.semester
  return (
    <details
      className="semester-band"
      data-current={!!semester?.is_current}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <ChevronRight size={15} aria-hidden="true" />
        <h2>{band.name ?? t('noSemesterName')}</h2>
        {semester?.is_current && <span className="semester-badge">{t('currentBadge')}</span>}
        {semester && (
          <span className="semester-facts">
            <span>{t('gradedOf', { graded: semester.graded_count, total: semester.module_count })}</span>
            <span>{t('semesterEctsLine', { earned: semester.earned_ects, planned: semester.planned_ects })}</span>
          </span>
        )}
        <span className="semester-average">
          <span className="sr-only">{t('semesterAverageLabel')} </span>
          {semester?.average ?? '–'}
        </span>
      </summary>
      <div className="semester-body">
        {children}
        {!band.modules.length && !band.courses.length && <p className="muted-text">{t('semesterEmpty')}</p>}
        {band.courses.length > 0 && (
          <ul className="semester-courses" aria-label={t('coursesWithoutModule')}>
            {band.courses.map((course) => (
              <li key={course.id}>
                <CourseChip id={course.id} name={course.display_name || course.name} link />
                <span className="muted-text">{t('courseWithoutModule')}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('recordCourseFor', { course: course.display_name || course.name })}
                  disabled={!canWrite}
                  onClick={() => onAdd(course)}
                >
                  {t('recordCourse')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}
