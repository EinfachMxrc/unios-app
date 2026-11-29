// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * The palette footer: the switch between search, quick open and commands, and
 * the keys that work in the open view. CommandPalette keeps the state.
 */
import { useT } from '@/i18n/useT'
import type { PaletteMode } from './palette/usePaletteSections'

/** Key caps are symbols, not words, so they stay the same in every language. */
export const KEYS = { up: '↑', down: '↓', enter: '↵', escape: 'esc', tab: 'Tab', command: '⌘' } as const

export const isMac = () => /Mac|iPhone|iPad/i.test(navigator.platform)

const MODES = [
  ['search', 'modeSearch', 'shortcutHintMac', 'shortcutHintOther'],
  ['quick', 'modeQuick', 'quickShortcutMac', 'quickShortcutOther'],
  ['commands', 'modeCommands', 'commandsShortcutMac', 'commandsShortcutOther'],
] as const

export function PaletteFooter({
  mode,
  onMode,
  searchable,
  status,
}: {
  mode: PaletteMode | 'capture'
  onMode: (mode: PaletteMode) => void
  searchable: boolean
  status?: string
}) {
  const { t } = useT('commandPalette')
  const mac = isMac()
  return (
    <div className="command-footer">
      <div className="command-modes" role="group" aria-label={t('modesLabel')}>
        {MODES.filter(([key]) => searchable || key !== 'quick').map(([key, label, macKeys, otherKeys]) => (
          <button type="button" key={key} aria-pressed={mode === key} onClick={() => onMode(key)}>
            <span>{key === 'search' && !searchable ? t('navigationText') : t(label)}</span>
            <kbd aria-hidden="true">{t(mac ? macKeys : otherKeys)}</kbd>
          </button>
        ))}
      </div>
      {mode !== 'capture' && (
        <div className="command-keys">
          <span>
            <kbd>{KEYS.up}</kbd>
            <kbd>{KEYS.down}</kbd> {t('footerNavigate')}
          </span>
          <span>
            <kbd>{KEYS.enter}</kbd> {t('footerOpen')}
          </span>
          <span>
            <kbd>{mac ? KEYS.command : t('keyControl')}</kbd>
            <kbd>{KEYS.enter}</kbd> {t('footerNewTab')}
          </span>
          {mode === 'search' && searchable && (
            <span>
              <kbd>{KEYS.tab}</kbd> {t('footerType')}
            </span>
          )}
          <span>
            <kbd>{KEYS.escape}</kbd> {t('footerClose')}
          </span>
        </div>
      )}
      {status && (
        <span className="command-footer-status" role="status">
          {status}
        </span>
      )}
      <details className="command-shortcuts">
        <summary>{t('moreShortcuts')}</summary>
        <p>{t('keyboardHint')}</p>
      </details>
    </div>
  )
}
