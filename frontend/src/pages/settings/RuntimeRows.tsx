// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { Select, SettingRow, Switch, type ControlProps } from './SettingsParts'
import { useRuntimeSettings, type RuntimeField, type RuntimeValues } from './useRuntimeSettings'

const hours = Array.from({ length: 24 }, (_, hour) => hour)
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`

function useRuntimeRow(field: RuntimeField) {
  const store = useRuntimeSettings()
  const canWrite = useWritableHost()
  const { t } = useT('runtimeSettings')
  const status = store.saveState?.field === field ? store.saveState : null
  return {
    values: store.values,
    disabled: !canWrite || !store.values,
    save: (change: Partial<RuntimeValues>) =>
      store.save(field, change, { pending: t('savingFeedback'), success: t('savedMessage') }),
    reset: store.reset,
    status: status ? (
      <ActionFeedback tone={status.tone} message={status.message} />
    ) : store.error && !store.values ? (
      <ActionFeedback tone="error" message={store.error} />
    ) : null,
  }
}

/** Free text and numbers are saved on Enter or when the field is left, never per keystroke. */
function DraftInput<Value>({
  value,
  format,
  parse,
  invalid,
  onSave,
  onEdit,
  ...input
}: ControlProps & {
  value: Value | undefined
  format: (value: Value) => string
  parse: (text: string) => Value | null
  invalid: string
  onSave: (value: Value) => void
  onEdit: () => void
  disabled: boolean
  inputMode?: 'numeric' | 'text'
}) {
  const stored = value === undefined ? '' : format(value)
  const [draft, setDraft] = useState(stored)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    setDraft(stored)
    setProblem('')
  }, [stored])
  function commit() {
    if (draft.trim() === stored) return
    const parsed = parse(draft.trim())
    if (parsed === null) {
      setProblem(invalid)
      return
    }
    setProblem('')
    if (format(parsed) === stored) setDraft(stored)
    else onSave(parsed)
  }
  return (
    <span className="settings-field">
      <input
        {...input}
        className="native-input"
        value={draft}
        aria-invalid={Boolean(problem)}
        onChange={(event) => {
          setDraft(event.target.value)
          setProblem('')
          onEdit()
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
        }}
      />
      {problem && (
        <span role="alert" className="settings-field-error">
          {problem}
        </span>
      )}
    </span>
  )
}

const wholeNumber = (min: number, max: number) => (text: string) => {
  const value = Number(text)
  return text && Number.isInteger(value) && value >= min && value <= max ? value : null
}

export function IntervalRow({
  id,
  field,
  min,
}: {
  id: 'connections.syncInterval' | 'backup.snapshotInterval'
  field: 'sync_interval_minutes' | 'snapshot_interval_minutes'
  min: number
}) {
  const { t } = useT('settings')
  const row = useRuntimeRow(field)
  return (
    <SettingRow id={id} status={row.status}>
      {(control) => (
        <DraftInput
          {...control}
          inputMode="numeric"
          value={row.values?.[field]}
          disabled={row.disabled}
          format={String}
          parse={wholeNumber(min, 1440)}
          invalid={t('numberRange', { min, max: 1440 })}
          onEdit={row.reset}
          onSave={(value) => row.save({ [field]: value })}
        />
      )}
    </SettingRow>
  )
}

export function WarningDaysRow() {
  const { t } = useT('runtimeSettings')
  const row = useRuntimeRow('deadline_warning_days')
  return (
    <SettingRow id="calendar.warningDays" status={row.status}>
      {(control) => (
        <DraftInput<number[]>
          {...control}
          value={row.values?.deadline_warning_days}
          disabled={row.disabled}
          format={(days) => days.join(', ')}
          parse={(text) => {
            const days = text.split(',').map((item) => wholeNumber(1, 365)(item.trim()))
            return days.every((day) => day !== null) && new Set(days).size === days.length && days.length <= 10
              ? (days as number[])
              : null
          }}
          invalid={t('warningDaysValidationError')}
          onEdit={row.reset}
          onSave={(days) => row.save({ deadline_warning_days: days })}
        />
      )}
    </SettingRow>
  )
}

export function QuietHoursRows() {
  const { t } = useT('runtimeSettings')
  const start = useRuntimeRow('quiet_hours_start')
  const end = useRuntimeRow('quiet_hours_end')
  const options = hours.map((hour) => ({ value: String(hour), label: clock(hour) }))
  const startValue = start.values?.quiet_hours_start ?? null
  const endValue = end.values?.quiet_hours_end ?? null
  return (
    <>
      <SettingRow id="calendar.quietStart" status={start.status}>
        {(control) => (
          <Select
            {...control}
            value={startValue === null ? '' : String(startValue)}
            disabled={start.disabled}
            options={[{ value: '', label: t('offOption') }, ...options]}
            onChange={(value) => {
              const hour = value === '' ? null : Number(value)
              // Both ends exist together or not at all.
              start.save({ quiet_hours_start: hour, quiet_hours_end: hour === null ? null : (endValue ?? 6) })
            }}
          />
        )}
      </SettingRow>
      <SettingRow id="calendar.quietEnd" status={end.status}>
        {(control) => (
          <Select
            {...control}
            value={endValue === null ? '' : String(endValue)}
            disabled={end.disabled || startValue === null}
            options={startValue === null ? [{ value: '', label: t('offOption') }] : options}
            onChange={(value) => end.save({ quiet_hours_end: Number(value) })}
          />
        )}
      </SettingRow>
    </>
  )
}

export function AutoTakeoverRow() {
  const row = useRuntimeRow('automatic_takeover_enabled')
  return (
    <SettingRow id="connections.autoTakeover" status={row.status}>
      {(control) => (
        <Switch
          {...control}
          checked={row.values?.automatic_takeover_enabled ?? false}
          disabled={row.disabled}
          onChange={(enabled) => row.save({ automatic_takeover_enabled: enabled })}
        />
      )}
    </SettingRow>
  )
}
