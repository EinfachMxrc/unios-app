// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import de from '@/i18n/locales/de/settingsCatalog'
import en from '@/i18n/locales/en/settingsCatalog'
import { categoryIds, categoryOf, matchSettings, parseSettingsHash, settingIds, settingKey } from './catalog'

describe('setting ids', () => {
  // Released ids are links and search keys: add new ones, never rename or drop one.
  it('keeps every released id', () => {
    expect([...settingIds].sort()).toMatchInlineSnapshot(`
      [
        "about.feedback",
        "about.source",
        "about.usageMetrics",
        "about.version",
        "agent.access",
        "agent.packages",
        "agent.sharing",
        "appearance.density",
        "appearance.highContrast",
        "appearance.reduceMotion",
        "appearance.sidebar",
        "appearance.textSize",
        "appearance.theme",
        "backup.export",
        "backup.snapshotInterval",
        "backup.status",
        "calendar.fitHours",
        "calendar.hourHeight",
        "calendar.quietEnd",
        "calendar.quietStart",
        "calendar.view",
        "calendar.warningDays",
        "calendar.weeklyDigest",
        "connections.autoTakeover",
        "connections.calendarFeed",
        "connections.devices",
        "connections.github",
        "connections.mail",
        "connections.moodle",
        "connections.portals",
        "connections.server",
        "connections.submissions",
        "connections.syncInterval",
        "connections.system",
        "editor.quickAccess",
        "editor.spellcheck",
        "editor.textSize",
        "general.advanced",
        "general.firstSteps",
        "general.language",
        "general.moduleAddons",
        "general.moduleAi",
        "general.moduleCourses",
        "general.moduleDeadlines",
        "general.moduleGrades",
        "general.moduleMail",
        "general.moduleNotifications",
        "general.moduleProjects",
        "general.moduleSearch",
        "learning.analytics",
        "learning.decks",
        "learning.exercises",
      ]
    `)
  })

  it('files every id under a known section and gives it title, help and search words', () => {
    expect(new Set(settingIds).size).toBe(settingIds.length)
    for (const id of settingIds) {
      expect(categoryIds, id).toContain(categoryOf(id))
      for (const text of [de, en])
        for (const part of ['title', 'help', 'keywords'] as const)
          expect(text[part][settingKey(id)], `${id} ${part}`).toBeTruthy()
    }
  })
})

describe('section links', () => {
  it('opens sections, single settings and the links released before', () => {
    expect(parseSettingsHash('#appearance')).toEqual({ category: 'appearance' })
    expect(parseSettingsHash('#appearance.theme')).toEqual({ category: 'appearance', anchor: 'appearance.theme' })
    expect(parseSettingsHash('#reminders')).toEqual({ category: 'calendar', anchor: 'calendar.warningDays' })
    expect(parseSettingsHash('#data')).toEqual({ category: 'backup' })
    expect(parseSettingsHash('#feedback')).toEqual({ category: 'about', anchor: 'about.feedback' })
    expect(parseSettingsHash('')).toEqual({ category: 'general' })
    expect(parseSettingsHash('#nothing')).toEqual({ category: 'general' })
  })
})

describe('search', () => {
  const entries: [string, string][] = [
    ['connections.devices', 'Geräte Weitere Geräte koppeln'],
    ['appearance.textSize', 'Schriftgröße Vergrößert die Oberfläche'],
  ]
  it('finds every typed word, without accents or case', () => {
    expect([...matchSettings('gerate KOPPELN', entries)!]).toEqual(['connections.devices'])
    // Typed without umlauts or ß, part of a word is enough.
    expect([...matchSettings('grosser', [['a', 'größer']])!]).toEqual(['a'])
    expect([...matchSettings('vergrossert', entries)!]).toEqual(['appearance.textSize'])
    expect([...matchSettings('gerät schrift', entries)!]).toEqual([])
  })
  it('stays out of the way while the field is empty', () => {
    expect(matchSettings('   ', entries)).toBeNull()
  })
})
