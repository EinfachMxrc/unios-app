// SPDX-License-Identifier: AGPL-3.0-or-later

import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { useApi } from '@/api'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import { shiftMenuDay } from '@/lib/mensa'
import type { CoursesResponse } from '@/types'

/** A date field with the three dates that are picked most often. */
export function DueField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useT('tasks')
  const { day } = useCampusDay()
  const id = useId()
  const quick = [
    [t('dueToday'), day],
    [t('dueTomorrow'), shiftMenuDay(day, 1)],
    [t('nextWeek'), shiftMenuDay(day, 7)],
    [t('noDate'), ''],
  ] as const
  return (
    <div className="task-field task-field-wide">
      <label htmlFor={id}>{t('dueLabel')}</label>
      <div className="task-due-field">
        <input id={id} type="date" value={value} onChange={(event) => onChange(event.target.value)} />
        <div role="group" aria-label={t('quickDue')}>
          {quick.map(([label, date]) => (
            <button type="button" key={label} aria-pressed={value === date} onClick={() => onChange(date)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function CourseField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useT('tasks')
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  return (
    <label className="task-field task-field-wide">
      <span>{t('courseLabel')}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('noCourse')}</option>
        {courses?.courses.map((item) => (
          <option key={item.id} value={item.id}>
            {item.display_name || item.name}
          </option>
        ))}
      </select>
    </label>
  )
}

const MAX_LABELS = 10

/** Labels as chips; Enter, a comma or leaving the field adds what was typed. */
export function LabelField({
  value,
  onChange,
  suggestions,
}: {
  value: string[]
  onChange: (value: string[]) => void
  suggestions: readonly string[]
}) {
  const { t } = useT('tasks')
  const [pending, setPending] = useState('')
  const id = useId()
  const listId = useId()
  const commit = (text: string) => {
    const label = text.replace(/\s+/g, ' ').trim().replace(/^#+/, '').trim()
    setPending('')
    if (!label || value.length >= MAX_LABELS) return
    if (!value.some((item) => item.toLocaleLowerCase('de') === label.toLocaleLowerCase('de')))
      onChange([...value, label])
  }
  return (
    <div className="task-field task-field-wide">
      <label htmlFor={id}>{t('labelsLabel')}</label>
      <div className="task-label-field">
        {value.map((label) => (
          <span className="task-label" key={label}>
            {label}
            <button
              type="button"
              aria-label={t('removeLabel', { label })}
              onClick={() => onChange(value.filter((item) => item !== label))}
            >
              <X size={11} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          list={listId}
          maxLength={40}
          value={pending}
          placeholder={t('labelsPlaceholder')}
          onChange={(event) => {
            const text = event.target.value
            if (text.endsWith(',')) commit(text.slice(0, -1))
            else setPending(text)
          }}
          onBlur={() => commit(pending)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && pending.trim() && !event.nativeEvent.isComposing) {
              event.preventDefault()
              commit(pending)
            }
          }}
        />
        <datalist id={listId}>
          {suggestions
            .filter((label) => !value.includes(label))
            .map((label) => (
              <option key={label} value={label} />
            ))}
        </datalist>
      </div>
    </div>
  )
}
