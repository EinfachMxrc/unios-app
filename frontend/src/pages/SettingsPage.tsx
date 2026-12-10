// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Bot,
  CalendarDays,
  DatabaseBackup,
  GraduationCap,
  Info,
  Keyboard,
  Palette,
  PenLine,
  Plug,
  Search,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Shell } from '@/components/Shell'
import { Empty } from '@/components/State'
import { useT } from '@/i18n/useT'
import { AgentSection } from './settings/AgentSection'
import { categoryIds, parseSettingsHash, type CategoryId } from './settings/catalog'
import { ConnectionsSection } from './settings/ConnectionsSection'
import { AboutSection, BackupSection } from './settings/DataSections'
import { AppearanceSection, CalendarSection, GeneralSection } from './settings/PreferenceSections'
import { SettingsSearchContext } from './settings/SettingsParts'
import { ShortcutsSection } from './settings/ShortcutsSection'
import { EditorSection, LearningSection } from './settings/StudySections'
import { RuntimeSettingsContext, useRuntimeSettingsStore } from './settings/useRuntimeSettings'
import { useSettingsSearch } from './settings/useSettingsSearch'
import './SettingsPage.css'

const categories: Record<CategoryId, { icon: LucideIcon; Section: ComponentType }> = {
  general: { icon: SlidersHorizontal, Section: GeneralSection },
  appearance: { icon: Palette, Section: AppearanceSection },
  calendar: { icon: CalendarDays, Section: CalendarSection },
  editor: { icon: PenLine, Section: EditorSection },
  learning: { icon: GraduationCap, Section: LearningSection },
  connections: { icon: Plug, Section: ConnectionsSection },
  backup: { icon: DatabaseBackup, Section: BackupSection },
  agent: { icon: Bot, Section: AgentSection },
  shortcuts: { icon: Keyboard, Section: ShortcutsSection },
  about: { icon: Info, Section: AboutSection },
}

export function SettingsPage() {
  const { t } = useT('settings')
  const location = useLocation()
  const navigate = useNavigate()
  const { category: active, anchor } = parseSettingsHash(location.hash)
  const [query, setQuery] = useState('')
  const { matches, categories: matched } = useSettingsSearch(query)
  const searching = matches !== null
  const runtime = useRuntimeSettingsStore()
  const currentLink = useRef<HTMLAnchorElement>(null)

  // A section loads when it is first shown and then stays, so drafts survive.
  const [visited, setVisited] = useState<ReadonlySet<CategoryId>>(() => new Set([active]))
  const wanted = [active, ...matched].filter((id) => !visited.has(id))
  if (wanted.length) setVisited(new Set([...visited, ...wanted]))

  useEffect(() => {
    currentLink.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active])
  useEffect(() => {
    const target = document.getElementById(anchor ?? active)
    if (anchor) target?.scrollIntoView?.({ block: 'center' })
    // Chosen from far down a long section, the next one starts at its heading.
    else if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView?.({ block: 'start' })
  }, [anchor, active, location.key])

  return (
    <Shell title={t('title')} eyebrow={t('eyebrow')}>
      <RuntimeSettingsContext.Provider value={runtime}>
        <div className="settings-workspace">
          <div className="settings-side">
            <div className="settings-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={query}
                aria-label={t('search')}
                placeholder={t('searchPlaceholder')}
                autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || !query) return
                  event.preventDefault()
                  setQuery('')
                }}
              />
              {query && (
                <button type="button" aria-label={t('searchClear')} onClick={() => setQuery('')}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <nav className="settings-nav" aria-label={t('sections')}>
              {categoryIds.map((id) => {
                const Icon = categories[id].icon
                const current = !searching && active === id
                return (
                  <Link
                    key={id}
                    ref={current ? currentLink : undefined}
                    to={`#${id}`}
                    aria-current={current ? 'page' : undefined}
                    onClick={(event) => {
                      if (!searching) return
                      // Leaving the results always lands in the chosen section.
                      event.preventDefault()
                      setQuery('')
                      navigate(`#${id}`)
                    }}
                  >
                    <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>{t(id)}</span>
                  </Link>
                )
              })}
            </nav>
          </div>
          <div className={`settings-content ${searching ? 'is-searching' : ''}`}>
            <SettingsSearchContext.Provider value={matches}>
              {categoryIds.map((id) => {
                const { Section } = categories[id]
                const shown = searching ? matched.has(id) : active === id
                return (
                  <section
                    key={id}
                    id={id}
                    hidden={!shown}
                    className="settings-section"
                    aria-labelledby={`${id}-heading`}
                  >
                    <h2 id={`${id}-heading`}>{t(id)}</h2>
                    {visited.has(id) && <Section />}
                  </section>
                )
              })}
            </SettingsSearchContext.Provider>
            {searching && (
              <div className="settings-empty" role="status">
                <Empty icon={Search} title={t('searchEmptyTitle')} text={t('searchEmptyText')} />
              </div>
            )}
          </div>
        </div>
      </RuntimeSettingsContext.Provider>
    </Shell>
  )
}
