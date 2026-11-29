// SPDX-License-Identifier: AGPL-3.0-or-later
import { useContext, useEffect, useState } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { Button } from '@/components/ui/button'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { useT } from '@/i18n/useT'
import {
  chordFromEvent,
  fixedShortcuts,
  resetAllShortcuts,
  resetShortcut,
  resolveShortcut,
  setShortcut,
  shortcutDefinitions,
  shortcutIds,
  shortcutProblem,
  type FixedGroup,
  type ShortcutId,
  type ShortcutProblem,
} from '@/lib/shortcuts'
import { SettingGroup, SettingsSearchContext } from './SettingsParts'
import { actionKey, shortcutGroups } from './shortcutText'

type Pending = { keys: string; problem: ShortcutProblem }

function useVisible(id: string) {
  const matches = useContext(SettingsSearchContext)
  return matches === null || matches.has(id)
}

function ShortcutRow({ id, announce }: { id: ShortcutId; announce: (message: string) => void }) {
  const { t } = useT('shortcuts')
  const { format, overrides } = useShortcutLabel()
  const [recording, setRecording] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const visible = useVisible(`shortcuts.${id}`)
  const action = t(`action.${actionKey(id)}`)
  const keys = resolveShortcut(id, overrides)
  const changed = overrides[id] !== undefined

  function assign(chosen: string) {
    setShortcut(id, chosen)
    setPending(null)
    announce(t('saved', { action, keys: format(chosen) }))
  }

  useEffect(() => {
    if (!recording) return
    // Capture phase on the window: while recording, no other shortcut reacts.
    function record(event: KeyboardEvent) {
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey
      if (plain && event.key === 'Tab') {
        setRecording(false)
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (plain && event.key === 'Escape') {
        setRecording(false)
        return
      }
      const chosen = chordFromEvent(event)
      if (!chosen) return
      setRecording(false)
      const problem = shortcutProblem(id, chosen)
      if (problem) setPending({ keys: chosen, problem })
      else assign(chosen)
    }
    window.addEventListener('keydown', record, true)
    return () => window.removeEventListener('keydown', record, true)
  })

  const problemText = () => {
    if (!pending) return ''
    const label = format(pending.keys)
    if (pending.problem.reason !== 'taken') return t(pending.problem.reason, { keys: label })
    const other = pending.problem.by.map((by) => t(`action.${actionKey(by)}`)).join(', ')
    return t('taken', { keys: label, other })
  }

  return (
    <div className="settings-row shortcut-row" data-setting={`shortcuts.${id}`} hidden={!visible}>
      <div className="settings-row-text">
        <strong>{action}</strong>
        {changed && <span className="shortcut-changed">{t('changed')}</span>}
      </div>
      <div className="settings-row-control">
        <button
          type="button"
          className={`shortcut-key ${recording ? 'is-recording' : ''}`}
          aria-label={t('change', { action })}
          aria-pressed={recording}
          onClick={() => {
            setPending(null)
            setRecording((value) => !value)
          }}
          onBlur={() => setRecording(false)}
        >
          {recording ? t('recording') : keys === null ? t('unassigned') : <kbd>{format(keys)}</kbd>}
        </button>
        <button
          type="button"
          className="shortcut-action"
          aria-label={t('reset', { action })}
          title={t('reset', { action })}
          disabled={!changed}
          onClick={() => {
            resetShortcut(id)
            setPending(null)
            announce(t('wasReset', { action }))
          }}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="shortcut-action"
          aria-label={t('remove', { action })}
          title={t('remove', { action })}
          disabled={keys === null}
          onClick={() => {
            setShortcut(id, null)
            setPending(null)
            announce(t('removed', { action }))
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {recording && (
        <p className="settings-row-status muted-text" role="status">
          {t('recording')} {t('recordingHint')}
        </p>
      )}
      {pending && (
        <div className="settings-row-status shortcut-problem">
          <ActionFeedback tone="error" message={problemText()} />
          {pending.problem.reason === 'taken' && (
            <Button size="sm" onClick={() => assign(pending.keys)}>
              {t('reassign')}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
            {t('cancel')}
          </Button>
        </div>
      )}
    </div>
  )
}

function FixedRow({ shortcut }: { shortcut: (typeof fixedShortcuts)[number] }) {
  const { t } = useT('shortcuts')
  const { format } = useShortcutLabel()
  const visible = useVisible(`fixed.${shortcut.id}`)
  return (
    <div className="settings-row shortcut-row" data-setting={`fixed.${shortcut.id}`} hidden={!visible}>
      <div className="settings-row-text">
        <strong>{t(`fixed.${shortcut.id}`)}</strong>
      </div>
      <div className="settings-row-control">
        {shortcut.keys.map((keys) => (
          <kbd key={keys}>{format(keys)}</kbd>
        ))}
      </div>
    </div>
  )
}

export function ShortcutsSection() {
  const { t } = useT('shortcuts')
  const { overrides } = useShortcutLabel()
  const [message, setMessage] = useState('')
  const searching = useContext(SettingsSearchContext) !== null
  const changed = Object.keys(overrides).length > 0
  const fixedGroups = ([...shortcutGroups, 'study', 'editor'] satisfies FixedGroup[]).filter((group) =>
    fixedShortcuts.some((shortcut) => shortcut.group === group),
  )
  return (
    <>
      {!searching && (
        <div className="shortcut-intro">
          <p>{t('intro')}</p>
          <Button
            size="sm"
            variant="outline"
            disabled={!changed}
            onClick={() => {
              resetAllShortcuts()
              setMessage(t('allReset'))
            }}
          >
            {t('resetAll')}
          </Button>
        </div>
      )}
      {message && <ActionFeedback tone="success" message={message} />}
      {shortcutGroups.map((group) => (
        <SettingGroup key={group} title={t(`group.${group}`)}>
          {shortcutIds
            .filter((id) => shortcutDefinitions[id].group === group)
            .map((id) => (
              <ShortcutRow key={id} id={id} announce={setMessage} />
            ))}
        </SettingGroup>
      ))}
      <div className="shortcut-fixed">
        {!searching && (
          <>
            <h3>{t('fixedHeading')}</h3>
            <p className="muted-text">{t('fixedHint')}</p>
          </>
        )}
        {fixedGroups.map((group) => (
          <SettingGroup key={group} title={t(`group.${group}`)}>
            {fixedShortcuts
              .filter((shortcut) => shortcut.group === group)
              .map((shortcut) => (
                <FixedRow key={shortcut.id} shortcut={shortcut} />
              ))}
          </SettingGroup>
        ))}
      </div>
    </>
  )
}
