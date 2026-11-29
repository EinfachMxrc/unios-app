// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect } from 'react'
import { ArrowDown, ArrowUp, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { localDate } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { ListPagination } from '@/components/ListPagination'
import { Failure, Loading } from '@/components/State'
import { UliBuddy } from '@/components/UliBuddy'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { relativeTime } from '@/lib/relativeTime'
import type { NotesResponse } from '@/types'
import './NotesOverview.css'

type Note = NotesResponse['notes'][number]
export type NoteSortKey = 'title' | 'course' | 'updated'
export type NoteSort = { key: NoteSortKey; order: 'asc' | 'desc' }
export const DEFAULT_NOTE_SORT: NoteSort = { key: 'updated', order: 'desc' }

/** A second click turns the column around; a new column starts in its natural direction. */
export function nextSort(current: NoteSort, key: NoteSortKey): NoteSort {
  if (current.key === key) return { key, order: current.order === 'asc' ? 'desc' : 'asc' }
  return { key, order: key === 'updated' ? 'desc' : 'asc' }
}

export function isNoteSort(value: unknown): value is NoteSort {
  const sort = value as NoteSort | null
  return !!sort && ['title', 'course', 'updated'].includes(sort.key) && ['asc', 'desc'].includes(sort.order)
}

function RecentNotes({ notes, hrefFor }: { notes: readonly Note[]; hrefFor: (id: string) => string }) {
  const { t } = useT('notes')
  if (!notes.length) return null
  return (
    <section className="notes-recent" aria-labelledby="notes-continue">
      <h2 id="notes-continue">{t('continueWriting')}</h2>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <Link className="note-card" data-entry={`note:${note.id}`} data-entry-title={note.title} to={hrefFor(note.id)}>
              <strong>{note.title}</strong>
              <span className="note-card-preview">{note.preview || t('overview.emptyPreview')}</span>
            </Link>
            <div className="note-card-meta">
              <CourseChip id={note.course_id} name={note.course_name} />
              <time dateTime={note.updated_at} title={localDate(note.updated_at)}>
                {relativeTime(note.updated_at)}
              </time>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SortHeader({
  column,
  label,
  sort,
  onSort,
}: {
  column: NoteSortKey
  label: string
  sort: NoteSort
  onSort: (key: NoteSortKey) => void
}) {
  const active = sort.key === column
  const Arrow = sort.order === 'asc' ? ArrowUp : ArrowDown
  return (
    <th
      scope="col"
      className={`notes-col-${column}`}
      aria-sort={active ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button type="button" onClick={() => onSort(column)}>
        {label}
        <Arrow size={13} aria-hidden="true" className={active ? 'is-active' : ''} />
      </button>
    </th>
  )
}

function NoteTable({
  notes,
  sort,
  onSort,
  onChoose,
  hrefFor,
}: {
  notes: readonly Note[]
  sort: NoteSort
  onSort: (key: NoteSortKey) => void
  onChoose: (id: string) => void
  hrefFor: (id: string) => string
}) {
  const { t } = useT('notes')
  return (
    <table className="notes-table">
      <thead>
        <tr>
          <SortHeader column="title" label={t('overview.title')} sort={sort} onSort={onSort} />
          <th scope="col" className="notes-col-preview">
            {t('overview.preview')}
          </th>
          <SortHeader column="course" label={t('courseLabel')} sort={sort} onSort={onSort} />
          <SortHeader column="updated" label={t('overview.updated')} sort={sort} onSort={onSort} />
        </tr>
      </thead>
      <tbody>
        {notes.map((note) => (
          // The title link carries keyboard and screen reader use; the row click only widens its target.
          <tr
            key={note.id}
            className="note-list-item"
            onClick={(event) => {
              if (event.target instanceof Element && event.target.closest('a, button')) return
              if (window.getSelection()?.toString()) return
              onChoose(note.id)
            }}
          >
            <td className="notes-col-title">
              <Link data-entry={`note:${note.id}`} data-entry-title={note.title} to={hrefFor(note.id)}>{note.title}</Link>
              {note.code && <span className="notes-code">{note.code}</span>}
            </td>
            <td className="notes-col-preview">
              <span>{note.preview || t('overview.emptyPreview')}</span>
            </td>
            <td className="notes-col-course">
              <CourseChip id={note.course_id} name={note.course_name} />
            </td>
            <td className="notes-col-updated">
              <time dateTime={note.updated_at} title={localDate(note.updated_at)}>
                {relativeTime(note.updated_at)}
              </time>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** With no page open: carry on where you left off, or find a page in the sortable list. */
export function NotesOverview({
  data,
  recent,
  loading,
  error,
  query,
  courseId,
  sort,
  canWrite,
  onQuery,
  onCourse,
  onSort,
  onPage,
  onChoose,
  onNew,
  hrefFor,
}: {
  data?: NotesResponse
  recent: readonly Note[]
  loading: boolean
  error: string | null
  query: string
  courseId: number | null
  sort: NoteSort
  canWrite: boolean
  onQuery: (value: string) => void
  onCourse: (value: number | null) => void
  onSort: (sort: NoteSort) => void
  onPage: (offset: number) => void
  onChoose: (id: string) => void
  onNew: () => void
  hrefFor: (id: string) => string
}) {
  const { t } = useT('notes')
  const notes = (data?.notes ?? []).filter((note) => !courseId || note.course_id === courseId)
  const total = data?.page?.total ?? notes.length
  const filtered = !!query || !!courseId
  // Cards repeat the newest pages, so they step aside while a search narrows the list.
  const showRecent = !query && !(data?.page?.offset ?? 0)
  const empty = !!data && !total && !filtered
  // A later page can lose its last note; the list then returns to the start.
  const stranded = !!data && !data.notes.length && !!data.page?.offset
  useEffect(() => {
    if (stranded) onPage(0)
  }, [stranded, onPage])
  return (
    <div className="notes-overview">
      {showRecent && !empty && <RecentNotes notes={recent} hrefFor={hrefFor} />}
      {empty ? (
        <div className="notes-empty">
          <UliBuddy mood="awake" size={72} />
          <h2>{t('noNotesTitle')}</h2>
          <p>{t('noNotesText')}</p>
          {canWrite && (
            <Button variant="outline" onClick={onNew}>
              <Plus size={16} /> {t('overview.firstNote')}
            </Button>
          )}
        </div>
      ) : (
        <section className="notes-list" aria-labelledby="notes-all">
          <div className="notes-toolbar">
            <h2 id="notes-all">
              {t('overview.allNotes')} <span>{total}</span>
            </h2>
            <label className="notes-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                aria-label={t('searchNotes')}
                placeholder={t('overview.filterPlaceholder')}
                value={query}
                maxLength={200}
                onChange={(event) => onQuery(event.target.value)}
              />
            </label>
            {data && (
              <select
                className="native-select"
                aria-label={t('filterByCourseAria')}
                value={courseId ?? ''}
                onChange={(event) => onCourse(event.target.value ? Number(event.target.value) : null)}
              >
                <option value="">{t('allCoursesOption')}</option>
                {data.courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {loading && !data ? (
            <Loading />
          ) : error ? (
            <Failure message={error} />
          ) : notes.length ? (
            <NoteTable
              notes={notes}
              sort={sort}
              onSort={(key) => onSort(nextSort(sort, key))}
              onChoose={onChoose}
              hrefFor={hrefFor}
            />
          ) : (
            <div className="notes-no-match">
              <p>{t('overview.noMatch')}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onQuery('')
                  onCourse(null)
                }}
              >
                {t('overview.resetFilter')}
              </Button>
            </div>
          )}
          <ListPagination page={data?.page} onPage={onPage} />
        </section>
      )}
    </div>
  )
}
