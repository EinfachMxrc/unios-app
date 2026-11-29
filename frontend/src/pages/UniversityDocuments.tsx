// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileText, SearchX } from 'lucide-react'
import { useApi } from '@/api'
import { FileGrid, FileTable } from '@/components/library/FileEntries'
import { FileToolbar, LayoutSwitch, useFileLayout } from '@/components/library/FileToolbar'
import { ListPagination } from '@/components/ListPagination'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useT } from '@/i18n/useT'
import type { Documents } from '@/lib/library'
import '@/components/library/Library.css'

/** Documents about the degree programme from the university portals, one area at a time. */
export function UniversityDocuments() {
  const { t } = useT('library')
  const { t: courses } = useT('courses')
  const { t: shell } = useT('shell')
  const [params, setParams] = useSearchParams()
  const [layout, setLayout] = useFileLayout()
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'date' | 'name'>('date')
  const [offset, setOffset] = useState(0)
  const term = useDebouncedValue(search).trim()
  const requested = /^[1-9]\d{0,15}$/.test(params.get('collection') ?? '') ? params.get('collection') : null
  const query = new URLSearchParams()
  if (requested) query.set('collection', requested)
  if (term) query.set('q', term)
  if (sort !== 'date') query.set('sort', sort)
  if (offset) query.set('offset', String(offset))
  const { data, error, loading, updatedAt, reload } = useApi<Documents>(
    `/api/library/documents${query.size ? `?${query}` : ''}`,
    { retainScope: `documents:${requested ?? ''}` },
  )
  const Entries = layout === 'grid' ? FileGrid : FileTable
  const collections = data?.collections ?? []

  return (
    <Shell
      title={shell('universityDocuments')}
      description={courses('universityDocumentsIntro')}
      cachedAt={updatedAt}
      actions={<LayoutSwitch layout={layout} onChange={setLayout} />}
    >
      <FileToolbar
        search={search}
        onSearch={(value) => {
          setSearch(value)
          setOffset(0)
        }}
      >
        {collections.length > 0 && (
          <select
            className="native-select"
            aria-label={t('collectionLabel')}
            value={data?.collection_id ?? ''}
            onChange={(event) => {
              setParams({ collection: event.target.value })
              setSearch('')
              setOffset(0)
            }}
          >
            {collections.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name} ({item.count})
              </option>
            ))}
          </select>
        )}
        <select
          className="native-select"
          aria-label={t('sortLabel')}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value === 'name' ? 'name' : 'date')
            setOffset(0)
          }}
        >
          <option value="date">{t('sortDate')}</option>
          <option value="name">{t('sortName')}</option>
        </select>
      </FileToolbar>
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <Failure message={error} retry={reload} />
      ) : !data || !collections.length ? (
        <Empty
          icon={FileText}
          title={t('documentsEmptyTitle')}
          text={t('documentsEmptyText')}
          action={
            <Button asChild variant="outline">
              <Link to="/system">{t('documentsEmptyAction')}</Link>
            </Button>
          }
        />
      ) : !data.files.length ? (
        term ? (
          <Empty icon={SearchX} title={t('noMatchTitle')} text={t('noMatchText')} />
        ) : (
          <Empty icon={FileText} title={t('documentsEmptyTitle')} text={t('documentsEmptyText')} />
        )
      ) : (
        <>
          <Entries files={data.files} />
          <ListPagination
            page={{ ...data.page, has_more: data.page.offset + data.page.limit < data.page.total }}
            onPage={setOffset}
          />
        </>
      )}
    </Shell>
  )
}
