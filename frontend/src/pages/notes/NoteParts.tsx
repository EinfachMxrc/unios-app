// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * The presentational parts of a note page. NoteDocument keeps the drafts,
 * revisions and conflict handling; these only show them and report choices.
 */
import { docText, parseBody } from '@/editor/doc'
import { NoteRevisionDiff } from './NoteRevisionDiff'
import { activeIntlLocale, localDate } from '@/api'
import { EntityActivity } from '@/components/EntityActivity'
import { MetadataEditor } from '@/components/MetadataEditor'
import { LinkedItems } from '@/components/LinkedItems'
import { NoteReferences } from '@/components/NoteReferences'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import type { archivedDraftsFor, NoteDraft } from '@/noteDraft'
import type { NoteDetail } from '@/types'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type ArchivedDraft = ReturnType<typeof archivedDraftsFor>[number]
export type ConflictChoice = 'both' | 'local' | 'remote' | 'manual'

/** Conflict and recovery views show readable text, not the stored block lines. */
function draftText(body: string): string {
  return docText(parseBody(body))
}

/** Own draft and the newer host version side by side, with the four ways out. */
export function NoteConflict({
  local,
  remote,
  onResolve,
}: {
  local: NoteDraft
  remote: NoteDetail
  onResolve: (choice: ConflictChoice) => void
}) {
  const { t } = useT('notes')
  return (
    <div className="note-conflict" role="alert">
      <h3>{t('conflictHeading')}</h3>
      <p>{t('conflictExplanation')}</p>
      <div className="note-conflict-versions">
        <section>
          <strong>{t('yourDraftLabel')}</strong>
          <pre>{draftText(local.body)}</pre>
        </section>
        <section>
          <strong>{t('currentHostVersionLabel')}</strong>
          <pre>{draftText(remote.body)}</pre>
        </section>
      </div>
      <div className="note-editor-actions">
        <Button size="sm" onClick={() => onResolve('both')}>
          {t('keepBothButton')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onResolve('local')}>
          {t('myVersionButton')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onResolve('remote')}>
          {t('currentVersionButton')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onResolve('manual')}>
          {t('editManuallyButton')}
        </Button>
      </div>
    </div>
  )
}

/** Saved versions, the file on disk, and drafts that were set aside. */
export function NoteHistory({
  data,
  archived,
  onRevision,
  onRestore,
}: {
  data: NoteDetail
  archived: ArchivedDraft[]
  onRevision: (revision: number | null) => void
  onRestore: (draft: ArchivedDraft) => void
}) {
  const { t } = useT('notes')
  return (
    <details className="note-history-details">
      <summary>{t('versionsAndFileSummary')}</summary>
      <div className="note-history" aria-label={t('versionsAria')}>
        {data.versions.map((item) => (
          <Button
            key={item.revision}
            size="sm"
            variant={item.revision === data.selected_revision ? 'default' : 'outline'}
            onClick={() => onRevision(item.revision === data.note.current_revision ? null : item.revision)}
          >
            {t('versionButton', { revision: item.revision })}
          </Button>
        ))}
      </div>
      {data.selected_revision !== data.note.current_revision && <NoteRevisionDiff older={data} />}
      <p className="muted-text note-file-path">
        {t('currentFileLabel')}{' '}
        {data.versions.find((item) => item.revision === data.note.current_revision)?.relative_path}
      </p>
      {archived.length > 0 && (
        <details>
          <summary>{t('archivedDraftsSummary', { count: archived.length })}</summary>
          {archived.map((item) => (
            <div className="note-archived-draft" key={item.writeId}>
              <strong>
                {item.title} · {new Date(item.updatedAt).toLocaleString(activeIntlLocale())}
              </strong>
              <pre>{draftText(item.body)}</pre>
              <Button size="sm" variant="outline" onClick={() => onRestore(item)}>
                {t('restoreDraftButton')}
              </Button>
            </div>
          ))}
        </details>
      )}
    </details>
  )
}

/** The facts of a note at a glance; properties, links and versions open on request. */
export function NoteSidePanel({
  data,
  id,
  onSaved,
  children,
}: {
  data: NoteDetail
  id: string
  onSaved: () => void
  children?: ReactNode
}) {
  const { t } = useT('notes')
  const [open, setOpen] = useState(false)
  return (
    <aside className="note-side-panel" aria-label={t('noteDetailsAria')}>
      <dl className="note-facts">
        {data.note.code && (
          <div>
            <dt>{t('codes.label')}</dt>
            <dd>{data.note.code}</dd>
          </div>
        )}
        <div>
          <dt>{t('courseLabel')}</dt>
          <dd>
            <Link to={`/courses/${data.note.course_id}`}>{data.note.course_name}</Link>
          </dd>
        </div>
        <div>
          <dt>{t('createdLabel')}</dt>
          <dd>{localDate(data.note.created_at)}</dd>
        </div>
        <div>
          <dt>{t('editedLabel')}</dt>
          <dd>{localDate(data.note.updated_at)}</dd>
        </div>
      </dl>
      <details className="note-context-details" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>{t('contextPropertiesTitle')}</summary>
        {/* Tags and history are only read once somebody asks for them. */}
        {open && (
          <>
            <MetadataEditor kind="note" id={id} />
            <EntityActivity kind="note" id={id} />
          </>
        )}
        <NoteReferences id={id} onSaved={onSaved} />
        <LinkedItems kind="note" id={id} />
      </details>
      {children}
    </aside>
  )
}
