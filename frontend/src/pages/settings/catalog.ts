// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Every setting has one stable id, `<category>.<name>`. The id is the row's
 * search key and deep link (`/settings#appearance.theme`) and is never renamed
 * once released; `catalog.test.ts` keeps the list from shrinking by accident.
 */
export const categoryIds = [
  'general',
  'appearance',
  'calendar',
  'editor',
  'learning',
  'connections',
  'backup',
  'agent',
  'shortcuts',
  'about',
] as const
export type CategoryId = (typeof categoryIds)[number]

export const settingIds = [
  'general.language',
  'general.moduleCourses',
  'general.moduleDeadlines',
  'general.moduleNotifications',
  'general.moduleSearch',
  'general.moduleProjects',
  'general.moduleGrades',
  'general.moduleAi',
  'general.moduleMail',
  'general.moduleAddons',
  'general.advanced',
  'general.firstSteps',
  'appearance.theme',
  'appearance.density',
  'appearance.textSize',
  'appearance.highContrast',
  'appearance.reduceMotion',
  'appearance.sidebar',
  'calendar.view',
  'calendar.fitHours',
  'calendar.hourHeight',
  'calendar.warningDays',
  'calendar.quietStart',
  'calendar.quietEnd',
  'calendar.weeklyDigest',
  'editor.textSize',
  'editor.spellcheck',
  'editor.quickAccess',
  'learning.decks',
  'learning.exercises',
  'learning.analytics',
  'connections.server',
  'connections.moodle',
  'connections.portals',
  'connections.mail',
  'connections.calendarFeed',
  'connections.devices',
  'connections.github',
  'connections.syncInterval',
  'connections.autoTakeover',
  'connections.submissions',
  'connections.system',
  'backup.status',
  'backup.export',
  'backup.snapshotInterval',
  'agent.access',
  'agent.sharing',
  'agent.packages',
  'about.version',
  'about.source',
  'about.feedback',
  'about.usageMetrics',
] as const
export type SettingId = (typeof settingIds)[number]

export const categoryOf = (id: SettingId) => id.slice(0, id.indexOf('.')) as CategoryId
/** Translation keys cannot contain the key separator. */
export const settingKey = <Id extends SettingId>(id: Id) =>
  id.replace('.', '_') as Id extends `${infer C}.${infer N}` ? `${C}_${N}` : never

/** Section links released before the category list; they keep working. */
const legacyHashes: Record<string, { category: CategoryId; anchor?: SettingId }> = {
  reminders: { category: 'calendar', anchor: 'calendar.warningDays' },
  data: { category: 'backup' },
  feedback: { category: 'about', anchor: 'about.feedback' },
}

export function parseSettingsHash(hash: string): { category: CategoryId; anchor?: SettingId } {
  const value = hash.replace(/^#/, '')
  if ((categoryIds as readonly string[]).includes(value)) return { category: value as CategoryId }
  if ((settingIds as readonly string[]).includes(value))
    return { category: categoryOf(value as SettingId), anchor: value as SettingId }
  return legacyHashes[value] ?? { category: 'general' }
}

/** Lower case without accents, so "gerat" finds "Gerät" and "strg" finds "Strg". */
export function foldSearchText(value: string): string {
  return value
    .toLocaleLowerCase('de-DE')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
}

/** Ids whose text contains every typed word, or null while nothing is typed. */
export function matchSettings(query: string, entries: Iterable<[string, string]>): ReadonlySet<string> | null {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return null
  const result = new Set<string>()
  for (const [id, text] of entries) {
    const haystack = foldSearchText(text)
    if (words.every((word) => haystack.includes(word))) result.add(id)
  }
  return result
}
