// SPDX-License-Identifier: AGPL-3.0-or-later

/* Which rows each view of the palette shows, and in which order. */
import { ArrowRight, BookOpen, FileText, FolderKanban, Hash, NotebookPen, type LucideIcon } from 'lucide-react'
import { HitContent } from '@/components/search/HitContent'
import { useChipLabel } from '@/components/search/SearchField'
import {
  chipKey,
  type RankedSearch,
  type SearchChip,
  type SearchGroup,
  type SearchHit,
  type SearchInput,
} from '@/components/search/searchModel'
import { useT } from '@/i18n/useT'
import type { RecentObject } from '@/lib/recentObjects'
import type { PaletteRow, PaletteSection } from './PaletteList'
import { commandMatch, type PaletteCommand } from './usePaletteCommands'

export type PaletteMode = 'search' | 'quick' | 'commands'

// Sections and commands named this closely stand above the content hits.
const STRONG_MATCH = 2
const STRONG_LIMIT = 3
const RECENT_LIMIT = 8

function Plain({ icon: Icon, label, meta, spin }: { icon: LucideIcon; label: string; meta?: string; spin?: boolean }) {
  return (
    <>
      <span className="hit-icon" aria-hidden="true">
        <Icon size={16} className={spin ? 'animate-spin' : undefined} />
      </span>
      <span className="hit-text">
        <strong>{label}</strong>
      </span>
      {meta && (
        <span className="hit-aside" aria-hidden="true">
          {meta}
        </span>
      )}
    </>
  )
}

function recentKind(to: string): { icon: LucideIcon; group: SearchGroup } {
  if (to.startsWith('/notes')) return { icon: NotebookPen, group: 'notes' }
  if (to.startsWith('/material/')) return { icon: FileText, group: 'material' }
  if (to.startsWith('/courses/')) return { icon: BookOpen, group: 'courses' }
  return { icon: FolderKanban, group: 'other' }
}

export function usePaletteSections({
  mode,
  input,
  query,
  group,
  suggestions,
  result,
  commands,
  recents,
  searchable,
  open,
  openHit,
  openResults,
  pick,
}: {
  mode: PaletteMode
  input: SearchInput
  /** The words searched for, without an unfinished filter word. */
  query: string
  group: SearchGroup | null
  suggestions: SearchChip[]
  result: RankedSearch | null
  commands: PaletteCommand[]
  recents: RecentObject[]
  searchable: boolean
  open: (to: string, newTab: boolean) => void
  openHit: (hit: SearchHit, newTab: boolean) => void
  openResults: (newTab: boolean) => void
  pick: (chip: SearchChip) => void
}): PaletteSection[] {
  const { t } = useT('commandPalette')
  const { t: tSearch } = useT('search')
  const chipLabel = useChipLabel()
  const typed = query.trim()
  const command = (item: PaletteCommand): PaletteRow => ({
    id: `row-${item.id}`,
    disabled: item.disabled,
    immediate: true,
    run: item.run,
    content: (
      <Plain
        icon={item.icon}
        spin={item.busy}
        label={item.label}
        meta={item.group === 'area' ? t('areaKind') : t('commandKind')}
      />
    ),
  })

  if (suggestions.length) {
    const heading = {
      course: tSearch('suggestCourses'),
      semester: tSearch('suggestSemesters'),
      label: tSearch('suggestLabels'),
      questions: '',
      before: '',
    }[suggestions[0].type]
    return [
      {
        id: 'filters',
        heading,
        rows: suggestions.map((chip) => ({
          id: `row-filter-${chipKey(chip)}-${'id' in chip ? chip.id : ''}`.replace(/\s+/g, '-'),
          immediate: true,
          run: () => pick(chip),
          content: <Plain icon={Hash} label={chipLabel(chip)} />,
        })),
      },
    ]
  }

  if (mode === 'commands') {
    if (!typed)
      return (
        [
          ['create', t('createLabel')],
          ['action', t('commandsLabel')],
          ['area', t('goTo')],
        ] as const
      ).map(([key, heading]) => ({
        id: key,
        heading,
        rows: commands.filter((item) => item.group === key).map(command),
      }))
    return [
      {
        id: 'commands',
        rows: commands
          .map((item) => ({ item, match: commandMatch(item, typed) }))
          .filter(({ match }) => match > 0)
          .sort((a, b) => b.match - a.match)
          .map(({ item }) => command(item)),
      },
    ]
  }

  const asking = Boolean(typed) || input.chips.length > 0
  if (!asking) {
    const recentRows: PaletteRow[] = recents
      .filter((item) => !group || recentKind(item.to).group === group)
      .slice(0, RECENT_LIMIT)
      .map((item, index) => ({
        id: `row-recent-${index}`,
        immediate: true,
        run: (newTab) => open(item.to, newTab),
        content: <Plain icon={recentKind(item.to).icon} label={item.title} />,
      }))
    const clear = commands.find((item) => item.id === 'action:clear-recents')
    const start = group
      ? []
      : commands.filter((item) =>
          mode === 'quick' ? item.group === 'area' : item.group === 'create' || item.id === 'action:sync',
        )
    return [
      {
        id: 'recent',
        heading: t('recentObjects'),
        rows: recentRows.length && clear ? [...recentRows, command(clear)] : recentRows,
      },
      { id: 'start', heading: mode === 'quick' ? t('goTo') : t('quickActions'), rows: start.map(command) },
    ]
  }

  // Sections and commands belong to the unfiltered list only.
  const local =
    typed && !group && !input.chips.length
      ? commands
          .filter((item) => mode === 'search' || item.group === 'area')
          .map((item) => ({ item, match: commandMatch(item, typed) }))
          .filter(({ match }) => match > 0)
          .sort((a, b) => b.match - a.match)
      : []
  const strong = local.filter(({ match }) => match >= STRONG_MATCH).slice(0, searchable ? STRONG_LIMIT : undefined)
  const weak = local.filter((entry) => !strong.includes(entry))
  const hits: PaletteRow[] = (searchable ? (result?.hits ?? []) : []).map((hit) => ({
    id: `row-hit-${hit.id}`,
    run: (newTab) => openHit(hit, newTab),
    content: <HitContent hit={hit} query={typed} />,
  }))
  const more: PaletteRow[] =
    hits.length && mode === 'search'
      ? [
          {
            id: 'row-results',
            run: openResults,
            content: <Plain icon={ArrowRight} label={t('openResults')} meta="⇧ ↵" />,
          },
        ]
      : []
  // One list, best first: no headings between sections, hits and the way to all results.
  return [
    {
      id: 'results',
      rows: [...strong.map(({ item }) => command(item)), ...hits, ...weak.map(({ item }) => command(item)), ...more],
    },
  ]
}
