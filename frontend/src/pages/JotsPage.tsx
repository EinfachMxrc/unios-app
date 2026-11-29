// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Lightbulb } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { Button } from '@/components/ui/button'
import { JotCapture } from '@/components/JotCapture'
import { Shell } from '@/components/Shell'
import { Empty, Failure, ListRows, Loading, Panel } from '@/components/State'
import { localDate, request, useApi } from '@/api'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useJotOutbox } from '@/hooks/useJotOutbox'
import { TrashUndo, type Trashed } from '@/components/TrashUndo'
import { moveToTrash } from '@/lib/trash'
import { flushJots } from '@/jotQueue'
import { mayCache } from '@/offlineCache'
import type { components } from '@/generated/api'
import type { Jot, JotsResponse } from '@/types'
import type { Incorporated } from './jots/JotAssignment'
import { IncorporatedNotice, JOT_VIEWS, JotPagination, JotViews, PAGE_SIZE, type JotViewName } from './jots/JotParts'
import { JotRow, useKindLabels } from './jots/JotRow'
import { jotName } from './jots/jotQueries'
import './jots/Jots.css'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const JOT_CODE = /^#jot-[1-9]\d{0,8}$/i

const EMPTY = {
  open: ['emptyOpenTitle', 'emptyOpenText'],
  incorporated: ['emptyIncorporatedTitle', 'emptyIncorporatedText'],
  week: ['emptyWeekTitle', 'emptyWeekText'],
  all: ['emptyTitle', 'emptyText'],
} as const

/** `#JOT-3` is a valid link; the page then continues with the entry's own anchor. */
function useJotCodeLink(hash: string) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const code = JOT_CODE.test(hash) ? hash.slice(1).toUpperCase() : null
  const { data } = useApi<components['schemas']['EntryView']>(`/api/entries/${code}`, { enabled: !!code })
  const resolved = code && data?.code === code ? data.id : null
  useEffect(() => {
    if (resolved) navigate({ search, hash: `#jot-${resolved}` }, { replace: true })
  }, [resolved, search, navigate])
}

export function JotsPage() {
  const { t } = useT('jots')
  const labels = useKindLabels()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  useJotCodeLink(location.hash)
  const requestedOffset = Number(params.get('offset') ?? 0)
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset >= 0 ? requestedOffset : 0
  const view: JotViewName = JOT_VIEWS.find((name) => name === params.get('view')) ?? 'open'
  const target =
    location.hash.startsWith('#jot-') && UUID.test(location.hash.slice(5)) ? location.hash.slice(5).toLowerCase() : null
  const queryParams = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(target ? 0 : offset) })
  if (target) queryParams.set('jot_id', target)
  else queryParams.set('preset', view)
  const course = Number(params.get('course_id'))
  if (Number.isSafeInteger(course) && course > 0) queryParams.set('course_id', String(course))
  const path = `/api/jots?${queryParams}`
  const result = useQuery<JotsResponse, Error>({
    queryKey: ['api', '/api/jots', path],
    queryFn: ({ signal }) => request<JotsResponse>(path, { signal }),
    networkMode: 'always',
    meta: { offlineCache: mayCache('/api/jots') },
  })
  const data = result.data
  const { pending } = useJotOutbox()
  const [pendingOffset, setPendingOffset] = useState(0)
  const actualPendingOffset = Math.min(
    pendingOffset,
    Math.max(0, Math.ceil(pending.length / PAGE_SIZE) - 1) * PAGE_SIZE,
  )
  const canWrite = useWritableHost()
  const { t: trash } = useT('trash')
  const [trashed, setTrashed] = useState<Trashed | null>(null)
  const [trashError, setTrashError] = useState('')
  const [incorporated, setIncorporated] = useState<Incorporated | null>(null)
  async function trashJot(jot: Jot) {
    setTrashError('')
    try {
      await moveToTrash('jot', jot.id)
      setTrashed({ kind: 'jot', id: jot.id, title: jotName(jot) })
    } catch (cause) {
      setTrashError(trash('failed', { reason: extractApiErrorMessage(cause) }))
    }
  }
  useEffect(() => {
    if (!target || !data?.jots.some((jot) => jot.id === target)) return
    const element = document.getElementById(`jot-${target}`)
    element?.scrollIntoView({ block: 'center' })
    element?.focus({ preventScroll: true })
  }, [target, data, result.dataUpdatedAt])
  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    if (key !== 'offset') next.delete('offset')
    setParams(next)
  }
  const [emptyTitle, emptyText] = EMPTY[view]
  // Working in or deleting the last entry of a later page leads back to the newest ones.
  const stranded = !target && !!data && !data.jots.length && !!data.page?.offset
  useEffect(() => {
    if (!stranded) return
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('offset')
        return next
      },
      { replace: true },
    )
  }, [stranded, setParams])
  return (
    <Shell title={t('pageTitle')} eyebrow={t('pageEyebrow')} cachedAt={result.dataUpdatedAt}>
      <section className="jot-compose" aria-label={t('newEntryPanelTitle')}>
        <JotCapture />
      </section>
      {pending.length > 0 && (
        <Panel
          title={t('pendingCountTitle', { count: pending.length })}
          action={
            <Button variant="outline" disabled={!canWrite} onClick={() => void flushJots()}>
              {t('flushNowButton')}
            </Button>
          }
        >
          <p className="muted-text mb-3">{t('pendingHint')}</p>
          <ListRows>
            {pending.slice(actualPendingOffset, actualPendingOffset + PAGE_SIZE).map((item) => (
              <article key={item.id} className="jot-row is-pending">
                <div className="jot-main">
                  <p className="jot-body">{item.body}</p>
                  <div className="jot-meta">
                    <span>{labels[item.kind]}</span>
                    <span>{localDate(item.created_at)}</span>
                  </div>
                </div>
              </article>
            ))}
          </ListRows>
          <JotPagination
            offset={actualPendingOffset}
            total={pending.length}
            hasMore={actualPendingOffset + PAGE_SIZE < pending.length}
            onChange={setPendingOffset}
          />
        </Panel>
      )}
      <section className="jot-list" aria-label={t('storedEntriesPanelTitle')}>
        {target ? (
          <p className="muted-text mb-3">
            <Link to={{ pathname: '/jots', search: location.search }}>{t('showAllEntries')}</Link>
          </p>
        ) : (
          <JotViews
            view={view}
            counts={data?.counts}
            onChange={(next) => update('view', next === 'open' ? null : next)}
          />
        )}
        {incorporated && (
          <IncorporatedNotice key={incorporated.jot.id} result={incorporated} onDone={() => setIncorporated(null)} />
        )}
        {trashed && <TrashUndo item={trashed} onDismiss={() => setTrashed(null)} onRestored={() => setTrashed(null)} />}
        {trashError && <Failure message={trashError} />}
        {result.error && <Failure message={result.error.message} retry={() => void result.refetch()} />}
        {result.isPending && !data ? (
          <Loading variant="rows" />
        ) : data?.jots.length ? (
          <ListRows>
            {data.jots.map((item) => (
              <JotRow
                key={item.id}
                jot={item}
                data={data}
                canWrite={canWrite}
                onTrash={(jot) => void trashJot(jot)}
                onIncorporated={setIncorporated}
              />
            ))}
          </ListRows>
        ) : data ? (
          <Empty
            icon={Lightbulb}
            title={target ? t('targetMissingTitle') : t(emptyTitle)}
            text={target ? t('targetMissingText') : t(emptyText)}
          />
        ) : null}
        {!target && data?.page && (
          <JotPagination
            offset={offset}
            total={data.page.total}
            hasMore={data.page.has_more}
            onChange={(next) => update('offset', String(next))}
          />
        )}
      </section>
    </Shell>
  )
}
