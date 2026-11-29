// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { ListChecks, NotebookPen, RotateCcw, Search, SearchX, StickyNote, Trash2 } from 'lucide-react'
import { activeIntlLocale, dateFromApi, localDate, useApi } from '@/api'
import { ActionFeedback } from '@/components/ActionFeedback'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CourseChip } from '@/components/CourseChip'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { relativeDuration } from '@/lib/relativeTime'
import { emptyTrash, eraseFromTrash, restoreFromTrash, type TrashItem, type TrashKind } from '@/lib/trash'
import './TrashPage.css'

type Pending = { kind: 'erase'; item: TrashItem } | { kind: 'empty' } | null

const KINDS = {
  note: { icon: NotebookPen, name: 'kindNote' },
  jot: { icon: StickyNote, name: 'kindJot' },
  task: { icon: ListChecks, name: 'kindTask' },
} as const

/** Course filter value: every course, entries without one, or one course id. */
type CourseFilter = 'all' | 'none' | `${number}`

const inCourse = (item: TrashItem, filter: CourseFilter) =>
  filter === 'all' || (filter === 'none' ? item.course_id === null : item.course_id === Number(filter))

/** Deleted notes, quick notes and tasks: filter them, bring them back, or erase them after one confirmation. */
export function TrashPage() {
  const { t } = useT('trash')
  const canWrite = useWritableHost()
  const { data, loading, error, updatedAt, reload } = useApi<{ items: TrashItem[] }>('/api/trash')
  const [confirming, setConfirming] = useState<Pending>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<TrashKind | null>(null)
  const [course, setCourse] = useState<CourseFilter>('all')
  const items = data?.items ?? []
  const courses = [...new Map(items.flatMap((item) => (item.course_name ? [[item.course_id, item.course_name]] : [])))]
  // A filtered-for course whose last entry just left falls back to all courses.
  const courseFilter = items.some((item) => inCourse(item, course)) ? course : 'all'
  const term = search.trim().toLocaleLowerCase()
  const matching = items.filter(
    (item) => inCourse(item, courseFilter) && (!term || item.title.toLocaleLowerCase().includes(term)),
  )
  const shown = matching.filter((item) => !kind || item.kind === kind)

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setFeedback(null)
    try {
      setFeedback({ tone: 'success', message: await action() })
    } catch (cause) {
      setFeedback({ tone: 'error', message: t('failed', { reason: extractApiErrorMessage(cause) }) })
    } finally {
      setBusy(false)
      setConfirming(null)
      reload()
    }
  }
  const restore = (item: TrashItem) =>
    run(async () => {
      await restoreFromTrash(item.kind, item.id)
      return t('restored', { title: item.title })
    })
  const confirmed = () => {
    if (confirming?.kind === 'erase') {
      const { item } = confirming
      void run(async () => {
        await eraseFromTrash(item.kind, item.id)
        return t('erased', { title: item.title })
      })
    } else if (confirming?.kind === 'empty') {
      void run(async () => t('emptied', { count: await emptyTrash() }))
    }
  }
  const chips: [TrashKind | null, string][] = [
    [null, t('filterAll')],
    ['note', t('filterNotes')],
    ['jot', t('filterJots')],
    ['task', t('filterTasks')],
  ]

  return (
    <Shell
      title={t('pageTitle')}
      description={t('intro')}
      cachedAt={updatedAt}
      actions={
        items.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="trash-erase"
            disabled={!canWrite || busy}
            onClick={() => setConfirming({ kind: 'empty' })}
          >
            <Trash2 size={15} /> {t('emptyTrash')}
          </Button>
        )
      }
    >
      {feedback && <ActionFeedback tone={feedback.tone} message={feedback.message} />}
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <Failure message={error} retry={reload} />
      ) : !items.length ? (
        <Empty icon={Trash2} title={t('emptyTitle')} text={t('emptyText')} />
      ) : (
        <>
          <div className="trash-filters">
            <label className="trash-search">
              <Search size={15} aria-hidden="true" />
              <Input
                type="search"
                aria-label={t('filterLabel')}
                placeholder={t('filterLabel')}
                value={search}
                maxLength={200}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="view-switch" role="group" aria-label={t('filterKind')}>
              {chips.map(([value, label]) => (
                <button key={value ?? 'all'} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
                  {label}
                  <span className="trash-chip-count">
                    {matching.filter((item) => !value || item.kind === value).length}
                  </span>
                </button>
              ))}
            </div>
            <select
              className="native-select"
              aria-label={t('filterCourse')}
              value={courseFilter}
              onChange={(event) => setCourse(event.target.value as CourseFilter)}
            >
              <option value="all">{t('allCourses')}</option>
              {courses.map(([id, name]) => (
                <option key={id} value={String(id)}>
                  {name}
                </option>
              ))}
              {items.some((item) => item.course_id === null) && <option value="none">{t('noCourse')}</option>}
            </select>
          </div>
          {!shown.length ? (
            <Empty
              icon={SearchX}
              title={t('noMatchTitle')}
              text={t('noMatchText')}
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch('')
                    setKind(null)
                    setCourse('all')
                  }}
                >
                  {t('resetFilter')}
                </Button>
              }
            />
          ) : (
            <table className="trash-table">
              <thead>
                <tr>
                  <th scope="col">{t('columnTitle')}</th>
                  <th scope="col">{t('columnKind')}</th>
                  <th scope="col">{t('columnCourse')}</th>
                  <th scope="col">{t('columnDeleted')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('columnActions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => {
                  const { icon: Icon, name } = KINDS[item.kind]
                  const deleted = dateFromApi(item.deleted_at)
                  return (
                    <tr key={`${item.kind}-${item.id}`}>
                      <td className="trash-cell-title">
                        <span>
                          <Icon size={16} aria-hidden="true" />
                          <strong title={item.title}>{item.title}</strong>
                        </span>
                      </td>
                      <td className="trash-cell-kind">{t(name)}</td>
                      <td className="trash-cell-course">
                        {item.course_id !== null && item.course_name ? (
                          <CourseChip id={item.course_id} name={item.course_name} />
                        ) : (
                          <span className="trash-no-course">{t('noCourse')}</span>
                        )}
                      </td>
                      <td className="trash-cell-deleted">
                        <time dateTime={deleted.toISOString()} title={localDate(item.deleted_at)}>
                          {relativeDuration(deleted, new Date(), activeIntlLocale())}
                        </time>
                      </td>
                      <td className="trash-cell-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!canWrite || busy}
                          aria-label={t('restoreLabel', { title: item.title })}
                          onClick={() => void restore(item)}
                        >
                          <RotateCcw size={14} /> {t('restore')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="trash-erase"
                          disabled={!canWrite || busy}
                          aria-label={t('eraseLabel', { title: item.title })}
                          onClick={() => setConfirming({ kind: 'erase', item })}
                        >
                          {t('erase')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </>
      )}
      {confirming && (
        <ConfirmDialog
          title={confirming.kind === 'empty' ? t('emptyTrashTitle') : t('eraseTitle')}
          text={
            confirming.kind === 'empty'
              ? t('emptyTrashText', { count: items.length })
              : t('eraseText', { title: confirming.item.title })
          }
          confirm={confirming.kind === 'empty' ? t('emptyTrash') : t('erase')}
          cancel={t('cancel')}
          busy={busy}
          onConfirm={confirmed}
          onCancel={() => setConfirming(null)}
        />
      )}
    </Shell>
  )
}
