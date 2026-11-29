// SPDX-License-Identifier: AGPL-3.0-or-later
import { Loader2, Undo2, type LucideIcon } from 'lucide-react'
import '@/components/PersonalTaskStatus.css'

export type StatusOption<T> = { value: T; label: string; icon: LucideIcon }

/** The shared look of a personal status: one button per step, quiet feedback and one step back. */
export function StatusControl<T extends string>({
  title,
  options,
  value,
  ready,
  disabled,
  pending,
  loadError,
  error,
  note,
  message,
  labels,
  onSelect,
  onRetry,
  onUndo,
}: {
  title: string
  options: StatusOption<T>[]
  value: T | null | undefined
  /** False until the stored status has arrived. */
  ready: boolean
  disabled: boolean
  pending: boolean
  loadError: string | null
  error: string | null
  note?: string
  message: string
  labels: { loading: string; saving: string; retry: string; undo: string }
  onSelect: (value: T) => void
  onRetry: () => void
  onUndo?: () => void
}) {
  return (
    <section className="personal-task-status" aria-label={title} aria-busy={pending}>
      <h3>{title}</h3>
      {loadError ? (
        <p className="personal-task-error" role="alert">
          {loadError}
          <button type="button" onClick={onRetry}>
            {labels.retry}
          </button>
        </p>
      ) : !ready ? (
        <p role="status">{labels.loading}</p>
      ) : (
        <>
          <div className="personal-task-switch" role="group" aria-label={title}>
            {options.map(({ value: option, label, icon: Icon }) => (
              <button
                type="button"
                key={option}
                aria-pressed={value === option}
                disabled={disabled || pending || value === option}
                onClick={() => onSelect(option)}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          {note && <p className="personal-task-note">{note}</p>}
          <div className="personal-task-feedback">
            <span role="status">
              {pending && <Loader2 size={14} aria-hidden="true" />}
              {pending ? labels.saving : message}
            </span>
            {onUndo && (
              <button type="button" disabled={disabled || pending} onClick={onUndo}>
                <Undo2 size={14} aria-hidden="true" />
                {labels.undo}
              </button>
            )}
          </div>
          {error && (
            <p className="personal-task-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  )
}
