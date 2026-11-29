// SPDX-License-Identifier: AGPL-3.0-or-later

/* Everything the palette can do besides finding content: create, go to, run. */
import {
  ArrowRight,
  Boxes,
  CalendarPlus,
  DatabaseBackup,
  Eraser,
  FilePlus2,
  Layers,
  ListPlus,
  MessageCircleQuestion,
  RefreshCw,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useApi } from '@/api'
import { nameMatch } from '@/components/search/searchModel'
import { sidebarCatalog } from '@/components/sidebarCatalog'
import { useT } from '@/i18n/useT'
import { courseName } from '@/lib/courseNames'
import { matchesMensa } from '@/lib/mensa'
import { clearRecentObjects } from '@/lib/recentObjects'
import { matchesRooms } from '@/lib/rooms'
import { usePreferences } from '@/preferences'
import type { CoursesResponse } from '@/types'

export const NEW_TASK = '/deadlines?new=task#tasks'

export interface PaletteCommand {
  id: string
  label: string
  icon: LucideIcon
  group: 'create' | 'action' | 'area'
  run: (newTab: boolean) => void
  disabled?: boolean
  busy?: boolean
}

export interface PaletteActions {
  open: (to: string, newTab: boolean) => void
  showActions: () => void
  confirmBackup: () => void
  capture: () => void
  sync: () => void
  canSync: boolean
  syncing: boolean
  hasRecents: boolean
}

/** How well a command answers what was typed; synonyms of an area count like its name. */
export function commandMatch(command: PaletteCommand, query: string): number {
  if (command.id === 'area:/mensa' && matchesMensa(query)) return 2
  if (command.id === 'area:/rooms' && matchesRooms(query)) return 2
  return nameMatch(command.label, query)
}

export function usePaletteCommands(actions: PaletteActions): PaletteCommand[] {
  const preferences = usePreferences()
  const { t } = useT('commandPalette')
  const { t: tShell } = useT('shell')
  const { t: tMore } = useT('more')
  const { t: tNav } = useT('nav')
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  const go = (
    id: string,
    label: string,
    to: string,
    icon: LucideIcon,
    group: PaletteCommand['group'],
  ): PaletteCommand => ({ id, label, icon, group, run: (newTab) => actions.open(to, newTab) })
  const areas = sidebarCatalog(preferences, tNav, tShell, tMore).map((item) =>
    go(`area:${item.to}`, item.label, item.to, item.icon, 'area'),
  )
  // With the content search switched off, courses are still reachable by name.
  const courseAreas =
    preferences.modules.courses && !preferences.modules.search
      ? (courses?.courses ?? []).map((course) =>
          go(`area:/courses/${course.id}`, courseName(course), `/courses/${course.id}`, ArrowRight, 'area'),
        )
      : []
  const create: PaletteCommand[] = [
    go('create:note', t('newNote'), '/notes?new=1', FilePlus2, 'create'),
    ...(preferences.modules.deadlines ? [go('create:task', t('newTask'), NEW_TASK, ListPlus, 'create'), go('create:event', t('newEvent'), '/calendar?new=event', CalendarPlus, 'create')] : []),
    { id: 'create:capture', label: t('quickCapture'), icon: Zap, group: 'create', run: actions.capture },
  ]
  const run: PaletteCommand[] = [
    {
      id: 'action:sync',
      label: t('syncData'),
      icon: RefreshCw,
      group: 'action',
      run: actions.sync,
      disabled: !actions.canSync,
      busy: actions.syncing,
    },
    ...(preferences.modules.courses ? [go('action:cards', t('dueCards'), '/study', Layers, 'action')] : []),
    go('action:questions', t('openQuestions'), '/collections?preset=questions', MessageCircleQuestion, 'action'),
    { id: 'action:entities', label: t('entityActions'), icon: Boxes, group: 'action', run: actions.showActions },
    { id: 'action:backup', label: t('backup'), icon: DatabaseBackup, group: 'action', run: actions.confirmBackup },
    ...(actions.hasRecents
      ? [
          {
            id: 'action:clear-recents',
            label: t('clearRecent'),
            icon: Eraser,
            group: 'action' as const,
            run: clearRecentObjects,
          },
        ]
      : []),
  ]
  return [...create, ...run, ...areas, ...courseAreas]
}
