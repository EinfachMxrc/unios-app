// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShortcutGroup, ShortcutId } from '@/lib/shortcuts'

export const shortcutGroups: ShortcutGroup[] = ['general', 'navigation', 'tabs', 'reader']

/** Translation keys cannot contain the key separator. */
export const actionKey = <Id extends ShortcutId>(id: Id) =>
  id.replace('.', '_') as Id extends `${infer Group}.${infer Name}` ? `${Group}_${Name}` : never
