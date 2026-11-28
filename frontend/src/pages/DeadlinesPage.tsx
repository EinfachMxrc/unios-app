// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApi } from '@/api'
import { DeadlineProposalsPanel } from '@/components/DeadlineProposalsPanel'
import { DeadlineList } from '@/components/deadlines/DeadlineList'
import { DeadlineSources } from '@/components/deadlines/DeadlineSources'
import { Shell } from '@/components/Shell'
import { TaskPeekDrawer, type PeekTarget } from '@/components/TaskPeekDrawer'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { useT } from '@/i18n/useT'
import { DEADLINE_OVERVIEW_PATH } from '@/lib/deadlineList'
import { useWorkspaceState } from '@/lib/workspaceState'
import { queryClient } from '@/offlineCache'
import type { Assignment } from '@/types'
import './ProductPlatform.css'
import './DeadlinesPage.css'

type PageView = 'deadlines' | 'tasks'
const isPageView = (value: unknown): value is PageView => value === 'deadlines' || value === 'tasks'

export function DeadlinesPage() {
  const { t } = useT('deadlineList')
  const { t: nav } = useT('nav')
  const { data: unresolved, reload: reloadUnresolved } = useApi<Assignment[]>('/api/assignments/unresolved')
  const [view, setView] = useWorkspaceState<PageView>('deadlines:view', 'deadlines', { valid: isPageView })
  const [peek, setPeek] = useState<PeekTarget | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    // The timetable used to live here; saved tabs and links still point at it.
    if (location.hash === '#timetable') navigate('/calendar', { replace: true })
    if (location.hash === '#tasks') setView('tasks')
  }, [location.hash, location.key, navigate, setView])
  const reloadList = () => {
    reloadUnresolved()
    for (const path of [DEADLINE_OVERVIEW_PATH, '/api/deadlines', '/api/overview'])
      void queryClient.invalidateQueries({ queryKey: ['api', path] })
  }
  return (
    <Shell
      title={nav('deadlines')}
      actions={
        <div className="view-switch deadline-page-switch" role="group" aria-label={t('viewLabel')}>
          <button type="button" aria-pressed={view === 'deadlines'} onClick={() => setView('deadlines')}>
            {t('viewDeadlines')}
          </button>
          <button type="button" aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}>
            {t('viewTasks')}
          </button>
        </div>
      }
    >
      {view === 'deadlines' ? (
        <div className="deadline-pane">
          <DeadlineProposalsPanel onChanged={reloadList} />
          <DeadlineList onPeek={setPeek} unresolved={unresolved ?? []} onConfirmed={reloadList} />
          <DeadlineSources onChanged={reloadList} />
        </div>
      ) : (
        <div className="deadline-pane">
          <TasksPanel />
        </div>
      )}
      {peek && <TaskPeekDrawer target={peek} onClose={() => setPeek(null)} />}
    </Shell>
  )
}
