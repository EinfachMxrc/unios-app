// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback } from 'react'
import { useT } from '@/i18n/useT'
import { formatShortcut, resolveShortcut, useShortcutOverrides, type ShortcutId } from '@/lib/shortcuts'

/** Readable key labels in the current language, following the student's own bindings. */
export function useShortcutLabel() {
  const { t } = useT('shortcuts')
  const overrides = useShortcutOverrides()
  const format = useCallback(
    (keys: string) =>
      formatShortcut(keys, {
        ctrl: t('keyCtrl'),
        shift: t('keyShift'),
        alt: t('keyAlt'),
        space: t('keySpace'),
        enter: t('keyEnter'),
        escape: t('keyEscape'),
      }),
    [t],
  )
  /** The current binding of a shortcut, or an empty string when it has none. */
  const label = useCallback(
    (id: ShortcutId) => {
      const keys = resolveShortcut(id, overrides)
      return keys === null ? '' : format(keys)
    },
    [format, overrides],
  )
  return { format, label, overrides }
}
