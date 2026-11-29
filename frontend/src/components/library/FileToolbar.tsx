// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LayoutGrid, List, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/useT'
import { usePreferences } from '@/preferences'
import type { FileLayout } from './FileEntries'

const LAYOUT_KEY = 'unios-file-layout'

/** Tiles by default; a chosen list view stays chosen on this device. */
export function useFileLayout() {
  const [layout, setLayout] = useState<FileLayout>(() => {
    try {
      return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const choose = (value: FileLayout) => {
    setLayout(value)
    try {
      localStorage.setItem(LAYOUT_KEY, value)
    } catch {
      /* The choice then lasts until the page is left. */
    }
  }
  return [layout, choose] as const
}

export function LayoutSwitch({ layout, onChange }: { layout: FileLayout; onChange: (layout: FileLayout) => void }) {
  const { t } = useT('library')
  return (
    <div className="view-switch file-layout-switch" role="group" aria-label={t('layoutLabel')}>
      <button type="button" aria-pressed={layout === 'grid'} onClick={() => onChange('grid')}>
        <LayoutGrid size={14} aria-hidden="true" />
        <span>{t('layoutGrid')}</span>
      </button>
      <button type="button" aria-pressed={layout === 'list'} onClick={() => onChange('list')}>
        <List size={14} aria-hidden="true" />
        <span>{t('layoutList')}</span>
      </button>
    </div>
  )
}

/** The switch between own files and university documents, the search field and further controls. */
export function FileToolbar({
  search,
  onSearch,
  children,
}: {
  search: string
  onSearch: (value: string) => void
  children?: ReactNode
}) {
  const { t } = useT('library')
  const { t: shell } = useT('shell')
  const preferences = usePreferences()
  return (
    <div className="file-toolbar">
      <nav className="file-sources" aria-label={t('sources')}>
        {preferences.modules.courses && <NavLink to="/drop">{t('ownFiles')}</NavLink>}
        <NavLink to="/university-documents">{shell('universityDocuments')}</NavLink>
      </nav>
      <div className="file-controls">
        <label className="file-search">
          <Search size={15} aria-hidden="true" />
          <Input
            type="search"
            aria-label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            value={search}
            maxLength={200}
            onChange={(event) => onSearch(event.target.value)}
          />
        </label>
        {children}
      </div>
    </div>
  )
}
