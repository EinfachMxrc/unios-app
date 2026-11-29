// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * The detail rail beside an entry (note, task, material): properties on top,
 * relations below. It collapses to one button; the choice stays on this device.
 */
import type { ReactNode } from 'react'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { EntityActivity } from '@/components/EntityActivity'
import { LinkedItems, type LinkKind } from '@/components/LinkedItems'
import { MetadataEditor } from '@/components/MetadataEditor'
import { useT } from '@/i18n/useT'
import { EntryContext } from './EntryContext'
import { useRailState } from './useRailState'
import './EntryRail.css'

export type RailProperty = { label: string; value: ReactNode }

type Props = {
  kind: LinkKind
  id: string
  rows?: RailProperty[]
  metadata?: Parameters<typeof MetadataEditor>[0]['kind']
  activity?: Parameters<typeof EntityActivity>[0]['kind']
  /** Editable properties, shown above the read-only rows. */
  editor?: ReactNode
  /** Extra relation tools of one kind of entry (note mentions, file actions). */
  children?: ReactNode
  className?: string
  /** Inside a panel that can already be closed, the rail has no collapse button. */
  fixed?: boolean
  /** Open until the person collapses it, also on narrow screens. */
  preferOpen?: boolean
}

export function EntryRail({
  kind,
  id,
  rows = [],
  metadata,
  activity,
  editor,
  children,
  className = '',
  fixed = false,
  preferOpen = false,
}: Props) {
  const { t } = useT('entry')
  const rail = useRailState(preferOpen)
  const open = fixed || rail.open
  if (!open)
    return (
      <aside className={`entry-rail is-collapsed ${className}`} aria-label={t('details')}>
        <button type="button" aria-expanded={false} aria-label={t('showDetails')} onClick={() => rail.setOpen(true)}>
          <PanelRightOpen size={16} aria-hidden="true" />
          <span>{t('details')}</span>
        </button>
      </aside>
    )
  return (
    <aside className={`entry-rail ${fixed ? 'is-fixed' : ''} ${className}`} aria-label={t('details')}>
      {!fixed && (
        <header>
          <h2>{t('details')}</h2>
          <button
            type="button"
            aria-expanded
            aria-label={t('hideDetails')}
            title={t('hideDetails')}
            onClick={() => rail.setOpen(false)}
          >
            <PanelRightClose size={16} aria-hidden="true" />
          </button>
        </header>
      )}
      <RailSection
        title={t('properties')}
        open={!rail.closed.includes('properties')}
        onToggle={(value) => rail.setSection('properties', value)}
      >
        {editor}
        {rows.length > 0 && (
          <dl>
            {rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value === null || row.value === undefined || row.value === '' ? t('unknown') : row.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {metadata && <MetadataEditor kind={metadata} id={id} />}
        {activity && <EntityActivity kind={activity} id={id} />}
      </RailSection>
      <RailSection
        title={t('links')}
        open={!rail.closed.includes('links')}
        onToggle={(value) => rail.setSection('links', value)}
      >
        <EntryContext kind={kind} id={id} />
        <LinkedItems kind={kind} id={id} />
        {children}
      </RailSection>
    </aside>
  )
}

function RailSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string
  open: boolean
  onToggle: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details
      className="entry-rail-section"
      open={open}
      onToggle={(event) => {
        // Nested disclosures report their own toggles through the same event.
        if (event.target === event.currentTarget && event.currentTarget.open !== open)
          onToggle(event.currentTarget.open)
      }}
    >
      <summary>
        <h3>{title}</h3>
      </summary>
      {open && <div className="entry-rail-body">{children}</div>}
    </details>
  )
}
