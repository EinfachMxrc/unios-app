// SPDX-License-Identifier: AGPL-3.0-or-later
import { ArrowDownToLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { openHref } from '@/lib/materialView'
import type { CourseTask } from '@/types'
import { fileKind } from './CourseResourceList'

export function TaskAttachments({ files }: { files: CourseTask['attachments'] }) {
  const { t } = useT('courses')
  if (!files.length) return null
  return (
    <section className="course-assignment-files">
      <h3>{t('attachmentsTitle')}</h3>
      <ul>
        {files.map((file) => {
          const { kind, Icon } = fileKind({ kind: 'file', name: file.name, filename: file.name }, file.mime_type)
          const opener = file.version_id ? openHref(file.version_id, file.name, file.mime_type ?? '') : null
          return (
            <li key={file.resource_id}>
              <span className="file-symbol" data-kind={kind}>
                <Icon size={16} aria-hidden="true" />
              </span>
              <span className="course-attachment-name">
                {opener ? <Link to={opener}>{file.name}</Link> : <strong>{file.name}</strong>}
                {file.removed_upstream && <small>{t('removedUpstreamShort')}</small>}
                {!file.version_id && <small>{t('attachmentPending')}</small>}
              </span>
              {file.version_id && (
                <a href={`/files/${file.version_id}`} aria-label={t('downloadAbout', { about: file.name })}>
                  <ArrowDownToLine size={15} aria-hidden="true" />
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
