// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Bookmark, BookmarkPlus } from 'lucide-react'
import { request, useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { useBusyAction } from '@/hooks/useBusyAction'
import { useT } from '@/i18n/useT'
import { EMPTY_FILTERS, filtersFromConfig, sameFilters, viewConfig, type TaskFilters } from '@/lib/tasks'
import type { Collection } from '@/pages/collections/collectionModel'

export type TaskLayout = 'due' | 'board'
const PATH = '/api/collections'

/** Views are ordinary collections of the kind "tasks", so they also show under Sammlungen. */
export function TaskSavedViews({
  filters,
  layout,
  activeId,
  disabled,
  onApply,
}: {
  filters: TaskFilters
  layout: TaskLayout
  activeId: number | null
  disabled: boolean
  onApply: (id: number | null, filters: TaskFilters, layout: TaskLayout) => void
}) {
  const { t } = useT('tasks')
  const { data, reload } = useApi<Collection[]>(PATH)
  const views = data?.filter((item) => item.config.kind === 'tasks') ?? []
  const active = views.find((item) => item.id === activeId)
  const filtered = !sameFilters(filters, EMPTY_FILTERS)
  const changed =
    !!active &&
    (!sameFilters(filtersFromConfig(active.config), filters) ||
      (active.config.view === 'board' ? 'board' : 'due') !== layout)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const { busy, error, run } = useBusyAction()

  async function save(target?: Collection) {
    const title = (target?.name ?? name).trim()
    if (!title) return
    setMessage('')
    await run(async () => {
      const saved = await request<Collection>(target ? `${PATH}/${target.id}` : PATH, {
        method: target ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: title,
          config: viewConfig(filters, layout),
          ...(target ? { expected_revision: target.revision } : {}),
        }),
      })
      reload()
      setNaming(false)
      setName('')
      setMessage(t('viewSaved', { name: saved.name }))
      onApply(saved.id, filters, layout)
    })
  }
  async function remove(target: Collection) {
    setMessage('')
    await run(async () => {
      await request(`${PATH}/${target.id}/archive`, { method: 'POST' })
      reload()
      setMessage(t('viewRemoved', { name: target.name }))
      onApply(null, filters, layout)
    })
  }

  return (
    <div className="task-views">
      {views.length > 0 && (
        <div className="task-view-chips" role="group" aria-label={t('savedViews')}>
          <button
            type="button"
            aria-pressed={!active && !filtered}
            onClick={() => onApply(null, EMPTY_FILTERS, layout)}
          >
            {t('allTasksView')}
          </button>
          {views.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={item.id === activeId}
              onClick={() =>
                onApply(item.id, filtersFromConfig(item.config), item.config.view === 'board' ? 'board' : 'due')
              }
            >
              <Bookmark size={12} aria-hidden="true" /> {item.name}
            </button>
          ))}
        </div>
      )}
      {naming ? (
        <form
          className="task-view-form"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setNaming(false)
          }}
        >
          <input
            autoFocus
            aria-label={t('viewName')}
            placeholder={t('viewNamePlaceholder')}
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={disabled || busy || !name.trim()}>
            {t('save')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setNaming(false)}>
            {t('cancel')}
          </Button>
        </form>
      ) : (
        <div className="task-view-actions">
          {active && changed && (
            <Button size="sm" variant="outline" disabled={disabled || busy} onClick={() => void save(active)}>
              {t('updateView')}
            </Button>
          )}
          {active && (
            <Button size="sm" variant="ghost" disabled={disabled || busy} onClick={() => void remove(active)}>
              {t('removeView')}
            </Button>
          )}
          {(active ? changed : filtered) && (
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setNaming(true)}>
              <BookmarkPlus size={14} aria-hidden="true" /> {t('saveView')}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="task-error">
          {t('failed', { reason: error })}
        </p>
      )}
      <p role="status" className="task-view-message">
        {message}
      </p>
    </div>
  )
}
