// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { CourseField, DueField, LabelField } from './TaskFields'
import { useCreateTask } from './useCreateTask'
import './Tasks.css'

export type ComposerDefaults = { due: string; course: number | null; label: string | null }

/** Writes tasks down one after another: date, course and labels stay for the next one. */
export function TaskComposer({
  defaults,
  suggestions,
  disabled,
  onClose,
}: {
  defaults: ComposerDefaults
  suggestions: readonly string[]
  disabled: boolean
  onClose: () => void
}) {
  const { t } = useT('tasks')
  const { title, setTitle, renew, busy, failure, submit } = useCreateTask('tasks:composer')
  const [due, setDue] = useState(defaults.due)
  const [course, setCourse] = useState(defaults.course === null ? '' : String(defaults.course))
  const [labels, setLabels] = useState<string[]>(defaults.label ? [defaults.label] : [])
  const [saved, setSaved] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const option =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      renew()
    }

  async function create() {
    const added = await submit({ due_on: due || null, course_id: course ? Number(course) : null, labels })
    if (added) setSaved(added)
    input.current?.focus()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="task-dialog task-composer"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          input.current?.focus()
        }}
      >
        <DialogTitle>{t('newTask')}</DialogTitle>
        <DialogDescription className="task-dialog-hint">{t('composerDescription')}</DialogDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <label className="task-field task-field-wide">
            <span>{t('titleLabel')}</span>
            <input
              ref={input}
              className="task-title-input"
              placeholder={t('addPlaceholder')}
              maxLength={300}
              value={title}
              disabled={disabled}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <DueField value={due} onChange={option(setDue)} />
          <CourseField value={course} onChange={option(setCourse)} />
          <LabelField value={labels} onChange={option(setLabels)} suggestions={suggestions} />
          {failure && (
            <p role="alert" className="task-error task-field-wide">
              {failure}
            </p>
          )}
          <p role="status" className="task-composer-status task-field-wide">
            {saved && t('created', { title: saved })}
          </p>
          <div className="task-dialog-actions task-field-wide">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('finish')}
            </Button>
            <Button type="submit" disabled={disabled || busy || !title.trim()}>
              {t('create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
