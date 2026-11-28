// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { BookOpen, ChevronDown } from 'lucide-react'
import { useApi } from '@/api'
import { MoodleCourseDiscovery } from '@/components/MoodleCourseDiscovery'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading, Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { CourseList } from '@/types'
import { CourseCardLink } from './courses/CourseCardLink'
import { groupBySemester, isGroupOpen } from './courses/semesterGroups'
import './courses/CourseList.css'

const NO_CHOICES: Record<string, boolean> = {}

export function Courses() {
  const [inactive, setInactive] = useState(false)
  const [choices, setChoices] = useWorkspaceState('courses:semesters', NO_CHOICES)
  const { t } = useT('courses')
  const { data, error, loading, updatedAt } = useApi<CourseList>(
    inactive ? '/api/course-overview?include_inactive=true' : '/api/course-overview',
  )
  const groups = data ? groupBySemester(data) : []
  return (
    <Shell title={t('title')} eyebrow={t('eyebrow')} cachedAt={updatedAt}>
      <div className="page-actions">
        <span className="muted-text">{t('count', { count: data?.courses.length ?? 0 })}</span>
        <div className="page-actions-group">
          <Button variant="outline" aria-pressed={inactive} onClick={() => setInactive(!inactive)}>
            {t('showInactive')}
          </Button>
        </div>
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <Failure message={error} />
      ) : groups.length ? (
        <div className="course-semesters">
          {groups.map((group, index) => {
            const open = isGroupOpen(group, index, groups, choices[group.key])
            const body = `semester-${group.key}`
            return (
              <section key={group.key} className="course-semester">
                <h2>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={body}
                    onClick={() => setChoices({ ...choices, [group.key]: !open })}
                  >
                    <ChevronDown size={16} aria-hidden="true" />
                    <span className="course-semester-name">{group.name ?? t('withoutSemester')}</span>
                    {group.current && <span className="course-semester-current">{t('currentSemester')}</span>}
                    <span className="course-semester-count">{t('count', { count: group.courses.length })}</span>
                  </button>
                </h2>
                <div id={body} className="course-list" hidden={!open}>
                  {open && group.courses.map((course) => <CourseCardLink key={course.id} course={course} />)}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        data && (
          <Panel title={t('overviewTitle')}>
            <Empty icon={BookOpen} title={t('emptyTitle')} text={t('emptyText')} />
          </Panel>
        )
      )}
      <MoodleCourseDiscovery />
    </Shell>
  )
}
