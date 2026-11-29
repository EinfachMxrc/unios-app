// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderDown, SearchX } from 'lucide-react'
import { useApi } from '@/api'
import { AssignDialog, type Assigned } from '@/components/library/AssignDialog'
import { DropBar } from '@/components/library/DropBar'
import { FileGrid, FileTable, isWaiting } from '@/components/library/FileEntries'
import { FileToolbar, LayoutSwitch, useFileLayout } from '@/components/library/FileToolbar'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import type { LibraryFile, OwnFiles } from '@/lib/library'
import '@/components/library/Library.css'

type Filter = 'all' | 'waiting' | 'links'

const matches = (file: LibraryFile, filter: Filter) =>
  filter === 'all' || (filter === 'links' ? file.type === 'link' : isWaiting(file))

/** Own files and links as tiles, with the bar to add more and the way into a course. */
export function DropPage() {
  const { t } = useT('library')
  const { data, error, loading, updatedAt, reload } = useApi<OwnFiles>('/api/library/own')
  const [layout, setLayout] = useFileLayout()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [assigning, setAssigning] = useState<LibraryFile | null>(null)
  const [assigned, setAssigned] = useState<Assigned | null>(null)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [reload])

  const files = data?.files ?? []
  const term = search.trim().toLocaleLowerCase()
  const shown = files.filter(
    (file) =>
      matches(file, filter) &&
      (!term || `${file.name} ${file.course_name ?? ''} ${file.url ?? ''}`.toLocaleLowerCase().includes(term)),
  )
  const chips: [Filter, string][] = [
    ['all', t('filterAll')],
    ['waiting', t('filterWaiting')],
    ['links', t('filterLinks')],
  ]
  const Entries = layout === 'grid' ? FileGrid : FileTable

  return (
    <Shell
      title={t('ownFiles')}
      description={t('ownIntro')}
      cachedAt={updatedAt}
      actions={<LayoutSwitch layout={layout} onChange={setLayout} />}
    >
      <FileToolbar search={search} onSearch={setSearch}>
        <div className="view-switch" role="group" aria-label={t('filterLabel')}>
          {chips.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
              <span className="file-chip-count">{files.filter((file) => matches(file, value)).length}</span>
            </button>
          ))}
        </div>
      </FileToolbar>
      {assigned && (
        <p role="status" className="file-assigned">
          {assigned.kind === 'link' ? (
            t('linkAssigned', { name: assigned.name })
          ) : (
            <>
              {t(assigned.createdVersion ? 'imported' : 'alreadyImported')}:{' '}
              <Link to={`/courses/${assigned.courseId}#resource-${assigned.resourceId}`}>{assigned.name}</Link>
            </>
          )}
        </p>
      )}
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <Failure message={error} retry={reload} />
      ) : !files.length ? (
        <Empty icon={FolderDown} title={t('emptyTitle')} text={t('emptyText')} />
      ) : !shown.length ? (
        <Empty
          icon={SearchX}
          title={t('noMatchTitle')}
          text={t('noMatchText')}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch('')
                setFilter('all')
              }}
            >
              {t('resetFilter')}
            </Button>
          }
        />
      ) : (
        <Entries
          files={shown}
          onAssign={(file) => {
            setAssigned(null)
            setAssigning(file)
          }}
        />
      )}
      {data && (
        <details className="file-folder">
          <summary>{t('folderSummary')}</summary>
          <p>{t('folderIntro')}</p>
          <code className="drop-folder">{data.folder}</code>
        </details>
      )}
      <DropBar />
      {assigning && (
        <AssignDialog
          file={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={(result) => {
            setAssigning(null)
            setAssigned(result)
            reload()
          }}
        />
      )}
    </Shell>
  )
}
