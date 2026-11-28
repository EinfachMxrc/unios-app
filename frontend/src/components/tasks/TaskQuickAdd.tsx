// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { useCreateTask } from './useCreateTask'
import './Tasks.css'

/** One line to write a task down. The text stays until the server has it. */
export function TaskQuickAdd({ defaultDue = '' }: { defaultDue?: string }) {
  const { t } = useT('tasks')
  const canWrite = useWritableHost()
  const { title, setTitle, renew, busy, failure, submit } = useCreateTask('tasks:draft')
  const [due, setDue] = useState(defaultDue)

  return (
    <form
      className="task-add"
      onSubmit={(event) => {
        event.preventDefault()
        void submit({ due_on: due || null, course_id: null }).then((saved) => saved && setDue(defaultDue))
      }}
    >
      <Plus size={15} aria-hidden="true" />
      <input
        className="task-add-title"
        aria-label={t('addLabel')}
        placeholder={t('addPlaceholder')}
        maxLength={300}
        value={title}
        disabled={!canWrite}
        title={canWrite ? undefined : t('readOnly')}
        onChange={(event) => setTitle(event.target.value)}
      />
      {title.trim() && (
        <>
          <input
            type="date"
            aria-label={t('dueLabel')}
            value={due}
            onChange={(event) => {
              setDue(event.target.value)
              renew()
            }}
          />
          <Button type="submit" size="sm" disabled={!canWrite || busy}>
            {t('add')}
          </Button>
        </>
      )}
      {failure && (
        <p role="alert" className="task-error">
          {failure}
        </p>
      )}
    </form>
  )
}
