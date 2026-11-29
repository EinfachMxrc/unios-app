// SPDX-License-Identifier: AGPL-3.0-or-later

import { useId } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { ExternalLink, Puzzle, type LucideIcon } from 'lucide-react'
import { sidebarCatalog } from '@/components/sidebarCatalog'
import { useSidebarLayout } from '@/components/sidebarLayout'
import { Shell } from '@/components/Shell'
import { SidebarCustomize } from '@/components/SidebarCustomize'
import type { CoursesResponse } from '@/types'
import { usePreferences } from '@/preferences'
import { useApi } from '@/api'
import { usePins } from '@/lib/pins'
import { AddonWidgetSlot } from '@/addons/AddonWidgetSlot'
import { safeAddonHref } from '@/addons/types'
import './MorePage.css'

/** The places that hold the student's own things, in the order they are shown. */
const CONTENT = [
  ['pinned', 'hintPinned'],
  ['drop', 'hintOwnFiles'],
  ['universityDocuments', 'hintDocuments'],
  ['jots', 'hintJots'],
  ['collections', 'hintCollections'],
  ['voice', 'hintVoice'],
  ['trash', 'hintTrash'],
] as const

export function MorePage() {
  const preferences = usePreferences()
  const layout = useSidebarLayout(preferences)
  const pinned = new Set([...layout.workspace, ...layout.library])
  const { t } = useT('more')
  const { t: tNav } = useT('nav')
  const { t: tShell } = useT('shell')
  const { data: courseData } = useApi<CoursesResponse>('/api/courses')
  const { data: addonNavigation } = useApi<{ id: string; name: string; url: string }[]>('/api/addons/navigation')
  const { data: pins } = usePins()
  const { data: trash } = useApi<{ items: unknown[] }>('/api/trash')
  const catalog = sidebarCatalog(preferences, tNav, tShell, t)
  const counts: Record<string, number | undefined> = { pinned: pins?.pins?.length, trash: trash?.items?.length }
  const content = CONTENT.flatMap(([id, hint]) => {
    const area = catalog.find((entry) => entry.id === id)
    return area ? [{ ...area, hint: t(hint), count: counts[id] }] : []
  })
  const inContent = new Set<string>(CONTENT.map(([id]) => id))
  const groups = [
    { id: 'quick', title: t('groupQuickAccess') },
    { id: 'learning', title: t('groupLearning') },
    { id: 'organization', title: t('groupOrganization') },
    { id: 'automation', title: t('groupAutomation') },
    { id: 'tools', title: t('toolsTitle') },
    { id: 'settings', title: t('groupSettings') },
  ].map((group) => ({
    ...group,
    items: catalog.filter(
      (area) =>
        ((area.group === group.id && !area.parent) ||
          (group.id === 'quick' && area.group === 'primary' && !pinned.has(area.id))) &&
        area.id !== 'more' &&
        !inContent.has(area.id),
    ),
  }))
  const renderGroups = (sections: typeof groups) => (
    <div className="more-groups">
      {sections
        .filter((group) => group.items.length)
        .map((group) => (
          <section className="more-group" key={group.title}>
            <h2>{group.title}</h2>
            <div>
              {group.items.map(({ to, label, icon: Icon }) => (
                <Link className="more-row" to={to} key={to}>
                  <Icon size={18} strokeWidth={1.8} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
    </div>
  )
  return (
    <Shell title={t('title')} actions={<SidebarCustomize courses={courseData?.courses} />}>
      <p className="more-intro">{t('intro')}</p>
      <section className="more-content" aria-labelledby="more-content-title">
        <h2 id="more-content-title">{t('groupContent')}</h2>
        <ul>
          {content.map(({ id, to, label, icon, hint, count }) => (
            <li key={id}>
              <ContentCard to={to} label={label} icon={icon} hint={hint} count={count} />
            </li>
          ))}
        </ul>
      </section>
      {renderGroups(groups.slice(0, 3))}
      {preferences.modules.addons && !!addonNavigation?.length && (
        <section className="more-group">
          <h2>{t('activeAddons')}</h2>
          <div>
            {addonNavigation.map((addon) => {
              const href = safeAddonHref(addon.url)
              return href ? (
                <Link className="more-row" to={href} key={addon.id}>
                  <Puzzle size={18} strokeWidth={1.8} />
                  <span>{addon.name}</span>
                </Link>
              ) : null
            })}
          </div>
        </section>
      )}
      <details className="more-tools" open={preferences.advanced || undefined}>
        <summary>{t('toolsTitle')}</summary>
        <p>{t('toolsHint')}</p>
        {renderGroups(groups.slice(3, 5))}
      </details>
      {renderGroups(groups.slice(5))}
      {preferences.modules.addons && <AddonWidgetSlot slot="more.section" />}
      <a className="more-source" href="https://github.com/EinfachMxrc/unios-app" target="_blank" rel="noreferrer">
        <ExternalLink size={15} /> {t('sourceCode')}
      </a>
    </Shell>
  )
}

/** The link is named by its title alone; hint and count describe it. */
function ContentCard({
  to,
  label,
  icon: Icon,
  hint,
  count,
}: {
  to: string
  label: string
  icon: LucideIcon
  hint: string
  count?: number
}) {
  const id = useId()
  return (
    <Link to={to} className="more-card" aria-labelledby={`${id}-name`} aria-describedby={`${id}-hint`}>
      <span className="more-card-icon" aria-hidden="true">
        <Icon size={19} strokeWidth={1.8} />
      </span>
      <strong id={`${id}-name`}>{label}</strong>
      {!!count && <span className="more-card-count">{count}</span>}
      <small id={`${id}-hint`}>{hint}</small>
    </Link>
  )
}
