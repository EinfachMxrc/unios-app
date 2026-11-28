// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ListChecks, ListFilter, Plus } from 'lucide-react'
import { useApi } from '@/api'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import {
  applyMove,
  boardColumns,
  buildTree,
  EMPTY_FILTERS,
  filterNodes,
  groupNodes,
  labelsOf,
  TASKS_PATH,
  type Task,
  type TaskFilters,
  type TasksResponse,
} from '@/lib/tasks'
import { useWorkspaceState } from '@/lib/workspaceState'
import { TaskBoard } from './TaskBoard'
import { TaskComposer, type ComposerDefaults } from './TaskComposer'
import { TaskDueView } from './TaskDueView'
import { TaskFilterBar } from './TaskFilterBar'
import { TaskSavedViews, type TaskLayout } from './TaskSavedViews'
import type { DropTarget } from './useBoardDrag'
import { useStatusName } from './TaskRow'
import { useTaskActions } from './useTaskActions'
import './Tasks.css'

type Setup = { layout: TaskLayout; filters: TaskFilters; viewId: number | null }
const INITIAL: Setup = { layout: 'due', filters: EMPTY_FILTERS, viewId: null }
const isSetup = (value: unknown): value is Setup => {
  const setup = value as Partial<Setup> | null
  return !!setup && (setup.layout === 'due' || setup.layout === 'board') && typeof setup.filters?.query === 'string'
}
const NO_TASKS: Task[] = []
/** After a navigation the page focuses its heading first; a dialog opens right after. */
const AFTER_NAVIGATION_MS = 120
const BUSY_PLACES = 'input,textarea,select,[contenteditable="true"],[role="textbox"]'

export function TasksPanel() {
  const { t } = useT('tasks')
  const statusName = useStatusName()
  const { data, loading, error, reload } = useApi<TasksResponse>(TASKS_PATH)
  const { day } = useCampusDay()
  const tasks = data?.tasks ?? NO_TASKS
  const actions = useTaskActions(tasks)
  const [setup, setSetup] = useWorkspaceState<Setup>('tasks:setup', INITIAL, { valid: isSetup })
  const { layout, filters, viewId } = setup
  const [expanded, setExpanded] = useState<string[]>([])
  const [doneOpen, setDoneOpen] = useState(false)
  const [composer, setComposer] = useState<ComposerDefaults | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const panel = useRef<HTMLElement>(null)
  const writable = actions.canWrite

  const shown = actions.moving ? applyMove(tasks, actions.moving) : tasks
  const nodes = filterNodes(buildTree(shown), filters, day)

  const compose = useCallback(
    () => setComposer({ due: filters.due === 'today' ? day : '', course: filters.course, label: filters.label }),
    [day, filters.course, filters.due, filters.label],
  )

  // A link from elsewhere: `?new=task` starts a task, `?task=<id>` shows one. Each arrival counts once.
  const location = useLocation()
  const handled = useRef('')
  const { show } = actions
  const loaded = !!data
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const wanted = params.get('task')
    const wantsNew = params.get('new') === 'task'
    const ready = wantsNew ? writable : !!wanted && loaded
    if (!ready || handled.current === location.key) return
    const timer = window.setTimeout(() => {
      handled.current = location.key
      if (wantsNew) compose()
      else if (wanted) show(wanted, [wanted])
    }, AFTER_NAVIGATION_MS)
    return () => window.clearTimeout(timer)
  }, [location.key, location.search, writable, loaded, compose, show])

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest(BUSY_PLACES)) return
      if (document.querySelector('[role="dialog"],dialog[open]')) return
      const key = event.key.toLowerCase()
      if (key === 'c' && writable) {
        event.preventDefault()
        compose()
        return
      }
      if (key !== 'j' && key !== 'k') return
      const items = [...(panel.current?.querySelectorAll<HTMLElement>('[data-task-focus]') ?? [])].filter(
        (item) => item.getClientRects().length > 0,
      )
      if (!items.length) return
      const at = items.indexOf(document.activeElement as HTMLElement)
      const step = key === 'j' ? 1 : -1
      const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, at + step))
      event.preventDefault()
      items[next].focus()
      items[next].scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [compose, writable])

  async function move(task: Task, target: DropTarget) {
    setAnnouncement('')
    if (await actions.move(task, target))
      setAnnouncement(t('moved', { title: task.title, status: statusName(target.status) }))
  }
  const isDisabled = (id: string) => !writable || actions.isBusy(id)
  const newButton = (
    <Button size="sm" disabled={!writable} title={writable ? undefined : t('readOnly')} onClick={compose}>
      <Plus size={14} aria-hidden="true" /> {t('newTask')}
    </Button>
  )

  return (
    <section ref={panel} className="tasks-panel" aria-label={t('title')} data-layout={layout}>
      <div className="task-toolbar">
        <div className="view-switch" role="group" aria-label={t('viewLabel')}>
          {(['due', 'board'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={layout === value}
              onClick={() => setSetup((current) => ({ ...current, layout: value }))}
            >
              {value === 'due' ? t('viewDue') : t('viewBoard')}
            </button>
          ))}
        </div>
        <span className="task-key-hint">{t('keyHint')}</span>
        {newButton}
      </div>
      {tasks.length > 0 && (
        <>
          <TaskFilterBar
            filters={filters}
            labels={labelsOf(tasks)}
            onChange={(next) => setSetup((current) => ({ ...current, filters: next }))}
          />
          <TaskSavedViews
            filters={filters}
            layout={layout}
            activeId={viewId}
            disabled={!writable}
            onApply={(id, next, nextLayout) => setSetup({ viewId: id, filters: next, layout: nextLayout })}
          />
        </>
      )}
      {actions.overlay}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {loading && !data ? (
        <Loading variant="rows" />
      ) : error && !data ? (
        <Failure message={error} retry={reload} />
      ) : !tasks.length ? (
        <Empty icon={ListChecks} title={t('emptyTitle')} text={t('emptyText')} />
      ) : !nodes.length ? (
        <Empty
          icon={ListFilter}
          title={t('noMatchTitle')}
          text={t('noMatchText')}
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSetup((current) => ({ ...current, filters: EMPTY_FILTERS }))}
            >
              {t('resetFilters')}
            </Button>
          }
        />
      ) : layout === 'board' ? (
        <TaskBoard
          columns={boardColumns(nodes)}
          today={day}
          disabled={!writable || !!actions.moving}
          onMove={(task, target) => void move(task, target)}
          onOpen={(task, sequence) => show(task.id, sequence)}
        />
      ) : (
        <TaskDueView
          groups={groupNodes(nodes, day)}
          today={day}
          isDisabled={isDisabled}
          expanded={expanded}
          doneOpen={doneOpen}
          onDoneToggle={setDoneOpen}
          onToggle={(id) =>
            setExpanded((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
          }
          onStatus={actions.setStatus}
          onOpen={(task, sequence) => show(task.id, sequence)}
        />
      )}
      {composer && (
        <TaskComposer
          defaults={composer}
          suggestions={labelsOf(tasks)}
          disabled={!writable}
          onClose={() => setComposer(null)}
        />
      )}
    </section>
  )
}
