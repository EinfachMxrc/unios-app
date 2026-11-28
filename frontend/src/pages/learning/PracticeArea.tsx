// SPDX-License-Identifier: AGPL-3.0-or-later

import { useT } from '@/i18n/useT'
import { useApi } from '@/api'
import { PracticePanel } from '@/components/PracticePanel'
import { Button } from '@/components/ui/button'
import { nextAccepted } from '@/lib/plannedWork'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { StudyBlock } from '@/types'
import '../study/decks.css'

/**
 * Saved exercises. Without an explicit course the planned study block decides
 * which course comes first; that choice is shown and can be lifted.
 */
export function PracticeArea({ courseId }: { courseId: number | null }) {
  const { t } = useT('learning')
  const { data: blocks } = useApi<StudyBlock[]>('/api/learning/blocks')
  const [allCourses, setAllCourses] = useWorkspaceState('practice:all-courses', false)
  const planned = courseId ? undefined : nextAccepted(blocks, (block) => block.starts_at)
  return (
    <div id="learning-practice">
      {planned && (
        <div className="practice-scope">
          <p>{allCourses ? t('practiceScopeAll') : t('practiceScopePlanned', { course: planned.course_name })}</p>
          <Button size="sm" variant="outline" onClick={() => setAllCourses(!allCourses)}>
            {allCourses ? t('practiceScopeOnly', { course: planned.course_name }) : t('practiceScopeShowAll')}
          </Button>
        </div>
      )}
      <PracticePanel courseId={courseId ?? (allCourses ? undefined : planned?.course_id)} />
    </div>
  )
}
