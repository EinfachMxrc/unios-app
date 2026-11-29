// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings that describe how UniOS looks and behaves for this person: general, appearance, calendar. */
import { Link } from 'react-router-dom'
import { setAccessibility, useAccessibility } from '@/accessibility'
import { useApi } from '@/api'
import { SidebarCustomize } from '@/components/SidebarCustomize'
import { setTheme, useTheme, type Theme } from '@/hooks/useTheme'
import { listSupportedLocales } from '@/i18n/localeMeta'
import { useT } from '@/i18n/useT'
import { useCalendarPreferences } from '@/lib/calendarPreferences'
import { setAdvanced, setDensity, setLanguage, setModule, usePreferences, type ModuleKey } from '@/preferences'
import type { CoursesResponse } from '@/types'
import type { SettingId } from './catalog'
import { QuietHoursRows, WarningDaysRow } from './RuntimeRows'
import { ServerToggleRow } from './ServerToggleRow'
import { Select, SettingBlock, SettingGroup, SettingRow, Switch, useSettingText } from './SettingsParts'

const modules: [SettingId, ModuleKey][] = [
  ['general.moduleCourses', 'courses'],
  ['general.moduleDeadlines', 'deadlines'],
  ['general.moduleNotifications', 'notifications'],
  ['general.moduleSearch', 'search'],
  ['general.moduleProjects', 'projects'],
  ['general.moduleGrades', 'grades'],
  ['general.moduleAi', 'ai'],
  ['general.moduleMail', 'mail'],
  ['general.moduleAddons', 'addons'],
]

export function GeneralSection() {
  const { t } = useT('settings')
  const { t: onboarding } = useT('releaseOnboarding')
  const preferences = usePreferences()
  const firstSteps = useSettingText('general.firstSteps')
  return (
    <>
      <SettingGroup title={t('groupBasics')}>
        <SettingRow id="general.language">
          {(control) => (
            <Select
              {...control}
              value={preferences.language}
              onChange={setLanguage}
              // Each language is listed under its own name, so it can be found
              // from any interface language and a new one needs no key here.
              options={listSupportedLocales().map((locale) => ({ value: locale.code, label: locale.nativeName }))}
            />
          )}
        </SettingRow>
        <SettingRow id="general.advanced">
          {(control) => <Switch {...control} checked={preferences.advanced} onChange={setAdvanced} />}
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={t('yourAreasTitle')} hint={t('yourAreasHint')}>
        {modules.map(([id, name]) => (
          <SettingRow key={id} id={id}>
            {(control) => (
              <Switch
                {...control}
                checked={preferences.modules[name]}
                onChange={(enabled) => setModule(name, enabled)}
              />
            )}
          </SettingRow>
        ))}
      </SettingGroup>
      <SettingGroup title={firstSteps.title} layout="stack">
        <SettingBlock id="general.firstSteps">
          <div className="settings-card settings-links">
            <p>{firstSteps.help}</p>
            <div>
              <Link className="subtle-link" to="/welcome">
                {onboarding('demo')}
              </Link>
              <Link className="subtle-link" to="/import">
                {onboarding('importTitle')}
              </Link>
              <Link className="subtle-link" to="/ai">
                {onboarding('workTitle')}
              </Link>
            </div>
          </div>
        </SettingBlock>
      </SettingGroup>
    </>
  )
}

export function AppearanceSection() {
  const { t } = useT('settings')
  const { t: quality } = useT('quality')
  const theme = useTheme()
  const preferences = usePreferences()
  const accessibility = useAccessibility()
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  return (
    <>
      <SettingGroup title={t('groupLook')}>
        <SettingRow id="appearance.theme">
          {(control) => (
            <Select<Theme>
              {...control}
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'system', label: t('themeSystem') },
                { value: 'light', label: t('themeLight') },
                { value: 'dark', label: t('themeDark') },
              ]}
            />
          )}
        </SettingRow>
        <SettingRow id="appearance.density">
          {(control) => (
            <Select
              {...control}
              value={preferences.density}
              onChange={setDensity}
              options={[
                { value: 'comfortable', label: quality('comfortable') },
                { value: 'compact', label: quality('compact') },
              ]}
            />
          )}
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={t('groupAccessibility')}>
        <SettingRow id="appearance.textSize">
          {(control) => (
            <Select
              {...control}
              value={accessibility.scale}
              onChange={(scale) => setAccessibility({ scale })}
              options={([100, 112, 125, 150] as const).map((size) => ({ value: size, label: `${size}%` }))}
            />
          )}
        </SettingRow>
        <SettingRow id="appearance.highContrast">
          {(control) => (
            <Switch
              {...control}
              checked={accessibility.contrast}
              onChange={(contrast) => setAccessibility({ contrast })}
            />
          )}
        </SettingRow>
        <SettingRow id="appearance.reduceMotion">
          {(control) => (
            <Switch
              {...control}
              checked={accessibility.reduceMotion}
              onChange={(reduceMotion) => setAccessibility({ reduceMotion })}
            />
          )}
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={t('groupNavigation')}>
        <SettingRow id="appearance.sidebar">
          {() => <SidebarCustomize courses={courses?.courses} className="settings-sidebar-trigger" />}
        </SettingRow>
      </SettingGroup>
    </>
  )
}

const HOUR_HEIGHTS = [40, 48, 56, 64, 80, 96, 112]

export function CalendarSection() {
  const { t } = useT('settings')
  const calendar = useCalendarPreferences()
  const heights = [...new Set([...HOUR_HEIGHTS, calendar.hourPx])].sort((a, b) => a - b)
  return (
    <>
      <SettingGroup title={t('groupCalendarView')}>
        <SettingRow id="calendar.view">
          {(control) => (
            <Select
              {...control}
              value={calendar.view}
              onChange={calendar.setView}
              options={[
                { value: 'day', label: t('viewDay') },
                { value: 'workweek', label: t('viewWorkweek') },
                { value: 'week', label: t('viewWeek') },
                { value: 'month', label: t('viewMonth') },
              ]}
            />
          )}
        </SettingRow>
        <SettingRow id="calendar.fitHours">
          {(control) => <Switch {...control} checked={calendar.fit} onChange={calendar.setFit} />}
        </SettingRow>
        <SettingRow id="calendar.hourHeight">
          {(control) => (
            <Select
              {...control}
              value={calendar.hourPx}
              disabled={calendar.fit}
              onChange={calendar.setHourPx}
              options={heights.map((value) => ({ value, label: t('hourHeightValue', { count: Math.round(value) }) }))}
            />
          )}
        </SettingRow>
      </SettingGroup>
      <SettingGroup title={t('groupReminders')}>
        <WarningDaysRow />
        <QuietHoursRows />
        <ServerToggleRow
          id="calendar.weeklyDigest"
          path="/api/digest/preference"
          method="PATCH"
          invalidate={['/api/digest']}
          messages={{ saving: t('digestSavingStatus'), on: t('digestOn'), off: t('digestOff') }}
        />
      </SettingGroup>
    </>
  )
}
