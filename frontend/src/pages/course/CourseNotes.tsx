// SPDX-License-Identifier: AGPL-3.0-or-later
import { FileText } from 'lucide-react'
import { Link } from 'react-router-dom'
import { localDate, useApi } from '@/api'
import { ListPagination } from '@/components/ListPagination'
import { Empty, Failure, ListRows, Loading, Panel } from '@/components/State'
import { useT } from '@/i18n/useT'
import { beginNewFreeNote } from '@/lib/sourceNoteSave'
import type { NotesResponse } from '@/types'

export function CourseNotes({
  courseId,
  notes,
  canWrite,
  onPage,
}: {
  courseId: string | undefined
  notes: ReturnType<typeof useApi<NotesResponse>>
  canWrite: boolean
  onPage: (offset: number) => void
}) {
  const { t } = useT('courses')
  const { data, error, loading } = notes
  return (
    <div className="course-notes" id="course-notes">
      <Panel
        title={t('notesTitle')}
        action={
          canWrite ? (
            <Link
              className="subtle-link"
              to={`/notes?new=1&course_id=${courseId}`}
              onClick={() => beginNewFreeNote(Number(courseId))}
            >
              {t('newNote')}
            </Link>
          ) : null
        }
      >
        {loading && !data ? (
          <Loading />
        ) : error ? (
          <Failure message={error} />
        ) : data?.notes.length ? (
          <>
            <ListRows>
              {data.notes.map((note) => (
                <div className="data-row" key={note.id}>
                  <FileText size={17} className="row-icon" />
                  <div>
                    <Link to={`/notes?id=${note.id}&course_id=${courseId}`}>{note.title}</Link>
                    <span className="row-subtitle">
                      {t('versionLabel', { version: note.current_revision })} · {localDate(note.updated_at)}
                    </span>
                  </div>
                </div>
              ))}
            </ListRows>
            <ListPagination page={data.page} onPage={onPage} />
          </>
        ) : (
          <Empty icon={FileText} title={t('noNotesTitle')} text={t('noNotesText')} />
        )}
      </Panel>
    </div>
  )
}
