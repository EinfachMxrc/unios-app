// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DropdownMenu } from 'radix-ui'
import { ArrowDownToLine, BookOpen, ExternalLink, FolderInput, MoreHorizontal, PanelTopOpen } from 'lucide-react'
import { activeIntlLocale, dateFromApi, localDate } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { PinButton } from '@/components/PinButton'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { fileBadge, linkHost, type LibraryFile } from '@/lib/library'
import { FileSymbol, FileThumbnail } from './FileVisual'

/** The year is only said when it is not the current one, so a tile's second line fits. */
function dayOf(value: string) {
  const thisYear = dateFromApi(value).getFullYear() === new Date().getFullYear()
  return localDate(value, { day: 'numeric', month: 'short', year: thisYear ? undefined : 'numeric' })
}

export type FileLayout = 'grid' | 'list'
type Props = { files: LibraryFile[]; onAssign?: (file: LibraryFile) => void }

/** Whether the file still waits to be put into a course (or changed since it was). */
export function isWaiting(file: LibraryFile): boolean {
  if (file.clip_id) return file.course_id === null
  return !!file.drop_name && !file.imported
}

function useTypeName() {
  const { t } = useT('library')
  return (file: LibraryFile) => (file.type === 'link' ? t('typeLink') : (fileBadge(file) ?? t('typeFile')))
}

export function useFileSize() {
  const { t } = useT('library')
  return (size: number) => {
    const number = new Intl.NumberFormat(activeIntlLocale(), { maximumFractionDigits: 1 })
    return size < 1_000_000
      ? t('sizeKilobytes', { value: number.format(Math.max(1, Math.ceil(size / 1000))) })
      : t('sizeMegabytes', { value: number.format(size / 1_000_000) })
  }
}

/** The file's name, leading to the best way of reading it that exists. */
function FileName({
  file,
  onAssign,
  children,
}: {
  file: LibraryFile
  onAssign?: Props['onAssign']
  children: ReactNode
}) {
  const shared = { className: 'file-open', title: file.name }
  if (file.open_url)
    return (
      <Link {...shared} to={file.open_url}>
        {children}
      </Link>
    )
  if (file.type === 'link' && file.url)
    return (
      <a {...shared} href={file.url} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  if (file.download_url)
    return (
      <a {...shared} href={file.download_url} download>
        {children}
      </a>
    )
  if (onAssign)
    return (
      <button type="button" {...shared} onClick={() => onAssign(file)}>
        {children}
      </button>
    )
  return <span {...shared}>{children}</span>
}

function FileMenu({ file, onAssign }: { file: LibraryFile; onAssign?: Props['onAssign'] }) {
  const { t } = useT('library')
  const canWrite = useWritableHost()
  const assignable = onAssign && (file.drop_name || file.clip_id)
  const assignLabel = file.clip_id
    ? t('chooseCourse')
    : !file.imported && file.resource_id
      ? t('recheck')
      : file.imported
        ? t('reassign')
        : t('assign')
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="file-menu-trigger" aria-label={t('moreActions', { name: file.name })}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="new-menu file-menu" align="end" sideOffset={4}>
          {file.open_url && (
            <DropdownMenu.Item asChild>
              <Link className="new-menu-item" to={file.open_url}>
                <PanelTopOpen size={15} aria-hidden="true" /> {t('open')}
              </Link>
            </DropdownMenu.Item>
          )}
          {file.url && (
            <DropdownMenu.Item asChild>
              <a className="new-menu-item" href={file.url} target="_blank" rel="noreferrer">
                <ExternalLink size={15} aria-hidden="true" /> {t('openLink')}
              </a>
            </DropdownMenu.Item>
          )}
          {file.download_url && (
            <DropdownMenu.Item asChild>
              <a className="new-menu-item" href={file.download_url} download>
                <ArrowDownToLine size={15} aria-hidden="true" /> {t('download')}
              </a>
            </DropdownMenu.Item>
          )}
          {file.resource_id && file.course_id && onAssign && (
            <DropdownMenu.Item asChild>
              <Link className="new-menu-item" to={`/courses/${file.course_id}#resource-${file.resource_id}`}>
                <BookOpen size={15} aria-hidden="true" /> {t('showInCourse')}
              </Link>
            </DropdownMenu.Item>
          )}
          {assignable && (
            <DropdownMenu.Item className="new-menu-item" disabled={!canWrite} onSelect={() => onAssign(file)}>
              <FolderInput size={15} aria-hidden="true" /> {assignLabel}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function FilePin({ file }: { file: LibraryFile }) {
  if (file.resource_id) return <PinButton kind="resource" id={file.resource_id} title={file.name} />
  if (file.clip_id) return <PinButton kind="clip" id={file.clip_id} title={file.name} />
  return null
}

/** The one thing a waiting file asks for, shown right on it. */
function AssignButton({ file, onAssign }: { file: LibraryFile; onAssign: NonNullable<Props['onAssign']> }) {
  const { t } = useT('library')
  const canWrite = useWritableHost()
  const label = file.clip_id ? t('chooseCourse') : file.resource_id ? t('recheck') : t('assign')
  return (
    <button
      type="button"
      className="file-assign"
      disabled={!canWrite}
      aria-label={`${label}: ${file.name}`}
      onClick={() => onAssign(file)}
    >
      {label}
    </button>
  )
}

function CourseOrState({ file, onAssign }: { file: LibraryFile; onAssign?: Props['onAssign'] }) {
  const { t } = useT('library')
  return (
    <>
      {onAssign && isWaiting(file) && <AssignButton file={file} onAssign={onAssign} />}
      {onAssign && file.course_id !== null && file.course_id !== undefined && file.course_name && (
        <CourseChip id={file.course_id} name={file.course_name} link />
      )}
      {file.removed_upstream && <span className="file-flag">{t('removedUpstream')}</span>}
    </>
  )
}

export function FileGrid({ files, onAssign }: Props) {
  const { t } = useT('library')
  return (
    <ul className="file-grid">
      {files.map((file) => (
        <li key={file.key} className="file-tile" data-file={file.name}>
          <FileName file={file} onAssign={onAssign}>
            <FileThumbnail file={file} />
            <span className="file-name">{file.name}</span>
          </FileName>
          <small className="file-meta">
            {file.type === 'link' && file.url
              ? linkHost(file.url)
              : t(file.type === 'link' ? 'typeLink' : 'typeDocument')}
            {' · '}
            {dayOf(file.modified_at)}
          </small>
          <div className="file-state">
            <CourseOrState file={file} onAssign={onAssign} />
          </div>
          <div className="file-corner">
            <FilePin file={file} />
            <FileMenu file={file} onAssign={onAssign} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function FileTable({ files, onAssign }: Props) {
  const { t } = useT('library')
  const typeName = useTypeName()
  const size = useFileSize()
  return (
    <table className="file-table" data-courses={onAssign ? 'shown' : 'hidden'}>
      <thead>
        <tr>
          <th scope="col">{t('columnName')}</th>
          <th scope="col">{t('columnType')}</th>
          {onAssign && <th scope="col">{t('columnCourse')}</th>}
          <th scope="col">{t('columnDate')}</th>
          <th scope="col">{t('columnSize')}</th>
          <th scope="col">
            <span className="sr-only">{t('columnActions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {files.map((file) => (
          <tr key={file.key} data-file={file.name}>
            <td className="file-cell-name">
              <FileName file={file} onAssign={onAssign}>
                <FileSymbol file={file} size={16} />
                <span className="file-name">{file.name}</span>
              </FileName>
            </td>
            <td className="file-cell-type">{typeName(file)}</td>
            {onAssign && (
              <td className="file-cell-course">
                <CourseOrState file={file} onAssign={onAssign} />
              </td>
            )}
            <td className="file-cell-date">{dayOf(file.modified_at)}</td>
            <td className="file-cell-size">{file.size ? size(file.size) : '–'}</td>
            <td className="file-cell-actions">
              <FilePin file={file} />
              <FileMenu file={file} onAssign={onAssign} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
