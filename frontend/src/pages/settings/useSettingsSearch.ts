// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from 'react'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { useT } from '@/i18n/useT'
import { fixedShortcuts, resolveShortcut, shortcutDefinitions, shortcutIds } from '@/lib/shortcuts'
import { categoryOf, matchSettings, settingIds, settingKey, type CategoryId } from './catalog'
import { actionKey } from './shortcutText'

/** The rows matching the search field across all categories, and the categories they live in. */
export function useSettingsSearch(query: string) {
  const { t } = useT('settings')
  const { t: catalog } = useT('settingsCatalog')
  const { t: keys } = useT('shortcuts')
  const { format, overrides } = useShortcutLabel()
  const matches = useMemo(() => {
    const entries: [string, string][] = settingIds.map((id) => {
      const key = settingKey(id)
      return [
        id,
        [catalog(`title.${key}`), catalog(`help.${key}`), catalog(`keywords.${key}`), t(categoryOf(id))].join(' '),
      ]
    })
    for (const id of shortcutIds) {
      const bound = resolveShortcut(id, overrides)
      entries.push([
        `shortcuts.${id}`,
        [
          keys(`action.${actionKey(id)}`),
          keys(`group.${shortcutDefinitions[id].group}`),
          bound ? format(bound) : '',
          t('shortcuts'),
        ].join(' '),
      ])
    }
    for (const shortcut of fixedShortcuts)
      entries.push([
        `fixed.${shortcut.id}`,
        [
          keys(`fixed.${shortcut.id}`),
          keys(`group.${shortcut.group}`),
          ...shortcut.keys.map(format),
          t('shortcuts'),
        ].join(' '),
      ])
    return matchSettings(query, entries)
  }, [query, t, catalog, keys, format, overrides])
  const categories = useMemo(() => {
    const result = new Set<CategoryId>()
    for (const id of matches ?? []) {
      const prefix = id.slice(0, id.indexOf('.'))
      result.add((prefix === 'fixed' ? 'shortcuts' : prefix) as CategoryId)
    }
    return result
  }, [matches])
  return { matches, categories }
}
