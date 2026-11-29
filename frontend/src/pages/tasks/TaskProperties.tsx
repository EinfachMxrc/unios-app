// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { useApi } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { useStatusName } from '@/components/tasks/TaskRow'
import { useT } from '@/i18n/useT'
import type { Task, TaskChanges, TaskStatus } from '@/lib/tasks'
import type { CoursesResponse } from '@/types'

/** A date being typed passes through years like 0002; only real dates are saved right away. */
const completeDate = (value: string) => /^(19|20)\d\d-\d\d-\d\d$/.test(value)

/** Status, due date and course save as soon as they are chosen. */
export function TaskProperties({
  task,
  disabled,
  onChange,
}: {
  task: Task
  disabled: boolean
  onChange: (changes: TaskChanges) => Promise<unknown>
}) {
  const { t: tasks } = useT('tasks')
  const statusName = useStatusName()
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  const [typed, setTyped] = useState<string | null>(null)

  function saveDate(value: string) {
    if ((value || null) === task.due_on) return setTyped(null)
    void onChange({ due_on: value || null }).then(() => setTyped(null))
  }

  return (
    <div className="task-properties">
      <label>
        <span>{tasks('statusLabel')}</span>
        <select
          value={task.status}
          disabled={disabled}
          onChange={(event) => void onChange({ status: event.target.value as TaskStatus })}
        >
          {(['open', 'doing', 'done'] as const).map((value) => (
            <option key={value} value={value}>
              {statusName(value)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{tasks('dueLabel')}</span>
        <input
          type="date"
          value={typed ?? task.due_on ?? ''}
          disabled={disabled}
          onChange={(event) => {
            setTyped(event.target.value)
            if (completeDate(event.target.value)) saveDate(event.target.value)
          }}
          // An emptied field counts once the person leaves it.
          onBlur={() => {
            if (typed === '') saveDate('')
          }}
        />
      </label>
      <label>
        <span>{tasks('courseLabel')}</span>
        <select
          value={task.course_id ?? ''}
          disabled={disabled}
          onChange={(event) => void onChange({ course_id: event.target.value ? Number(event.target.value) : null })}
        >
          <option value="">{tasks('noCourse')}</option>
          {task.course_id !== null && !courses?.courses.some((item) => item.id === task.course_id) && (
            <option value={task.course_id}>{task.course_name}</option>
          )}
          {courses?.courses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.display_name || item.name}
            </option>
          ))}
        </select>
      </label>
      {task.course_id !== null && task.course_name && <CourseChip id={task.course_id} name={task.course_name} />}
    </div>
  )
}
