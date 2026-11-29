// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { setJotIncorporated } from '@/lib/jotNoteTransfer'
import type { JotsResponse } from '@/types'
import type { Incorporated } from './JotAssignment'
import { invalidateJots, jotName } from './jotQueries'

export const JOT_VIEWS = ['open', 'incorporated', 'week', 'all'] as const
export type JotViewName = (typeof JOT_VIEWS)[number]
export const PAGE_SIZE = 20

const VIEW_LABELS = {
  open: 'viewOpen',
  incorporated: 'viewIncorporated',
  week: 'viewWeek',
  all: 'viewAll',
} as const

/** The four ready-made lists, each with the number of entries behind it. */
export function JotViews({
  view,
  counts,
  onChange,
}: {
  view: JotViewName
  counts: JotsResponse['counts']
  onChange: (view: JotViewName) => void
}) {
  const { t } = useT('jots')
  return (
    <div className="jot-views" role="group" aria-label={t('viewsAria')}>
      {JOT_VIEWS.map((name) => (
        <button key={name} type="button" aria-pressed={view === name} onClick={() => onChange(name)}>
          {t(VIEW_LABELS[name])} {counts && <span>{counts[name]}</span>}
        </button>
      ))}
    </div>
  )
}

/** Confirms what just became a note, even when the row has left the list. */
export function IncorporatedNotice({ result, onDone }: { result: Incorporated; onDone: () => void }) {
  const { t } = useT('jots')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  async function undo() {
    setBusy(true)
    setFailure('')
    try {
      await setJotIncorporated(result.jot.id, null)
      invalidateJots()
      onDone()
    } catch (cause) {
      setFailure(extractApiErrorMessage(cause))
      setBusy(false)
    }
  }
  return (
    <div className="jot-notice" role="status">
      <CheckCircle2 size={16} aria-hidden="true" />
      <span>
        {failure || t('incorporatedNotice', { name: result.jot.code ?? jotName(result.jot), title: result.noteTitle })}
      </span>
      <Link to={`/notes?id=${result.noteId}`}>{t('openNote')}</Link>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void undo()}>
        {t('undoButton')}
      </Button>
    </div>
  )
}

export function JotPagination({
  offset,
  total,
  hasMore,
  onChange,
}: {
  offset: number
  total: number
  hasMore: boolean
  onChange: (offset: number) => void
}) {
  const { t } = useT('jots')
  if (total <= PAGE_SIZE && offset === 0) return null
  return (
    <nav className="flex flex-wrap items-center gap-2 mt-3" aria-label={t('paginationAria')}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))}
      >
        {t('previousPage')}
      </Button>
      <span className="muted-text text-sm">
        {t('pageSummary', {
          page: Math.floor(offset / PAGE_SIZE) + 1,
          pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
          count: total,
        })}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!hasMore}
        onClick={() => onChange(offset + PAGE_SIZE)}
      >
        {t('nextPage')}
      </Button>
    </nav>
  )
}
