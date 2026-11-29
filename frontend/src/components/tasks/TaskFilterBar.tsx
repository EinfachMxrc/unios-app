// SPDX-License-Identifier: AGPL-3.0-or-later

import { Search, X } from 'lucide-react'
import { useApi } from '@/api'
import { useT } from '@/i18n/useT'
import { EMPTY_FILTERS, sameFilters, type DueFilter, type TaskFilters } from '@/lib/tasks'
import type { CoursesResponse } from '@/types'

const DUE_OPTIONS = {
  all: 'dueAll',
  overdue: 'groupOverdue',
  today: 'groupToday',
  week: 'groupWeek',
  undated: 'groupUndated',
} as const satisfies Record<DueFilter, string>

export function TaskFilterBar({
  filters,
  labels,
  onChange,
}: {
  filters: TaskFilters
  labels: readonly string[]
  onChange: (filters: TaskFilters) => void
}) {
  const { t } = useT('tasks')
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch })
  // A saved view may name a label that no task carries any more.
  const options =
    filters.label && !labels.some((label) => label.toLocaleLowerCase('de') === filters.label!.toLocaleLowerCase('de'))
      ? [...labels, filters.label]
      : labels
  const selected =
    options.find((label) => label.toLocaleLowerCase('de') === filters.label?.toLocaleLowerCase('de')) ?? ''

  return (
    <div className="task-filters" role="search" aria-label={t('filterLabel')}>
      <label className="task-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          aria-label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          maxLength={120}
          value={filters.query}
          onChange={(event) => set({ query: event.target.value })}
        />
      </label>
      <select
        className="native-select"
        aria-label={t('courseLabel')}
        data-active={filters.course !== null || undefined}
        value={filters.course ?? ''}
        onChange={(event) => set({ course: event.target.value ? Number(event.target.value) : null })}
      >
        <option value="">{t('allCourses')}</option>
        {courses?.courses.map((item) => (
          <option key={item.id} value={item.id}>
            {item.display_name || item.name}
          </option>
        ))}
      </select>
      {options.length > 0 && (
        <select
          className="native-select"
          aria-label={t('labelFilter')}
          data-active={!!filters.label || undefined}
          value={selected}
          onChange={(event) => set({ label: event.target.value || null })}
        >
          <option value="">{t('allLabels')}</option>
          {options.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
      )}
      <select
        className="native-select"
        aria-label={t('dueFilter')}
        data-active={filters.due !== 'all' || undefined}
        value={filters.due}
        onChange={(event) => set({ due: event.target.value as DueFilter })}
      >
        {(Object.keys(DUE_OPTIONS) as DueFilter[]).map((value) => (
          <option key={value} value={value}>
            {t(DUE_OPTIONS[value])}
          </option>
        ))}
      </select>
      {!sameFilters(filters, EMPTY_FILTERS) && (
        <button type="button" className="task-reset" onClick={() => onChange(EMPTY_FILTERS)}>
          <X size={13} aria-hidden="true" /> {t('resetFilters')}
        </button>
      )}
    </div>
  )
}
