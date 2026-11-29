// SPDX-License-Identifier: AGPL-3.0-or-later
import { createContext, useContext, useId, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { usePreferences } from '@/preferences'
import { settingKey, type SettingId } from './catalog'

/** Ids matching the search field, or null while nothing is searched. */
export const SettingsSearchContext = createContext<ReadonlySet<string> | null>(null)

function useHidden(id: string) {
  const matches = useContext(SettingsSearchContext)
  return matches !== null && !matches.has(id)
}

export function useSettingText(id: SettingId) {
  const { t } = useT('settingsCatalog')
  const key = settingKey(id)
  return { title: t(`title.${key}`), help: t(`help.${key}`) }
}

export type ControlProps = { 'aria-label': string; 'aria-describedby': string }

/** Title and short help on the left, the control on the right. */
export function SettingRow({
  id,
  children,
  status,
}: {
  id: SettingId
  children: (control: ControlProps) => ReactNode
  status?: ReactNode
}) {
  const { title, help } = useSettingText(id)
  const hidden = useHidden(id)
  const helpId = useId()
  return (
    <div className="settings-row" id={id} data-setting={id} hidden={hidden}>
      <div className="settings-row-text">
        <strong>{title}</strong>
        <p id={helpId}>{help}</p>
      </div>
      <div className="settings-row-control">{children({ 'aria-label': title, 'aria-describedby': helpId })}</div>
      {status && <div className="settings-row-status">{status}</div>}
    </div>
  )
}

/** A setting with its own shape (a card or a panel) that search still finds and hides as one piece. */
export function SettingBlock({ id, children, wide }: { id: SettingId; children: ReactNode; wide?: boolean }) {
  const hidden = useHidden(id)
  return (
    <div className={`settings-block ${wide ? 'is-wide' : ''}`} id={id} data-setting={id} hidden={hidden}>
      {children}
    </div>
  )
}

/** A titled group. Styles hide it while none of its settings match the search. */
export function SettingGroup({
  title,
  hint,
  layout = 'rows',
  children,
}: {
  /** Left out where the section heading already says it. */
  title?: string
  hint?: string
  layout?: 'rows' | 'stack' | 'cards'
  children: ReactNode
}) {
  const heading = useId()
  return (
    <section className="settings-group" aria-labelledby={title ? heading : undefined}>
      {title && <h3 id={heading}>{title}</h3>}
      {hint && <p className="settings-group-hint">{hint}</p>}
      <div className={`settings-group-${layout}`}>{children}</div>
    </section>
  )
}

/** System technology stays one click away; the advanced view and a search open it. */
export function SettingAdvanced({ children }: { children: ReactNode }) {
  const { t } = useT('settings')
  const preferences = usePreferences()
  const searching = useContext(SettingsSearchContext) !== null
  return (
    <details
      className="settings-group settings-advanced"
      // Uncontrolled otherwise, so the person's own choice stays while they edit.
      {...(searching || preferences.advanced ? { open: true } : {})}
    >
      <summary>
        <ChevronRight size={15} aria-hidden="true" /> {t('advanced')}
      </summary>
      <div className="settings-group-rows">{children}</div>
    </details>
  )
}

export function Switch({
  checked,
  onChange,
  disabled = false,
  busy = false,
  ...control
}: ControlProps & {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      {...control}
      aria-checked={checked}
      aria-busy={busy}
      className={`setting-switch ${checked ? 'is-on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

export function Select<Value extends string | number>({
  value,
  options,
  onChange,
  disabled,
  ...control
}: ControlProps & {
  value: Value
  options: readonly { value: Value; label: string }[]
  onChange: (value: Value) => void
  disabled?: boolean
}) {
  return (
    <select
      {...control}
      className="native-select"
      value={value}
      disabled={disabled}
      onChange={(event) => {
        const chosen = options.find((option) => String(option.value) === event.target.value)
        if (chosen) onChange(chosen.value)
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
