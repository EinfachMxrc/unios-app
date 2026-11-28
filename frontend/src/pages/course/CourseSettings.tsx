// SPDX-License-Identifier: AGPL-3.0-or-later
import { Settings2 } from 'lucide-react'
import { CourseDisplayName } from '@/components/CourseDisplayName'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import type { CourseDetail } from '@/types'
import type { useCourseActions } from './useCourseActions'

export function CourseSettings({
  detail,
  actions,
  canWrite,
  reload,
}: {
  detail: CourseDetail
  actions: ReturnType<typeof useCourseActions>
  canWrite: boolean
  reload: () => void
}) {
  const { t } = useT('courses')
  const { busy, changeActivity, changeSemester } = actions
  return (
    <details className="course-settings">
      <summary>
        <Settings2 size={16} />
        {t('courseSettings')}
      </summary>
      <div className="course-settings-popover">
        <CourseDisplayName key={detail.course.id} course={detail.course} disabled={!canWrite} reload={reload} />
        <div className="course-status-actions">
          <Button variant="outline" size="sm" disabled={busy || !canWrite} onClick={() => void changeActivity()}>
            {detail.course.is_active ? t('makeInactive') : t('makeActive')}
          </Button>
          <select
            aria-label={t('assignSemester')}
            className="native-select"
            value={detail.course.semester_id ?? ''}
            disabled={busy || !canWrite}
            onChange={(event) => changeSemester(event.target.value)}
          >
            <option value="" disabled>
              {t('chooseSemester')}
            </option>
            {detail.semesters.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </details>
  )
}
