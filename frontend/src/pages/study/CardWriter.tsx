// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, RotateCw } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { ApiError, request } from '@/api'
import { Button } from '@/components/ui/button'
import { useBusyAction } from '@/hooks/useBusyAction'
import { useWritableHost } from '@/hooks/host'
import { queryClient } from '@/offlineCache'
import { invalidateStudyReads } from '@/studyQueries'
import { useWorkspaceState } from '@/lib/workspaceState'
import { randomId } from '@/lib/uuid'
import type { StudyCard } from '@/studyTypes'
import { refreshCardBrowsers } from './useCardEditor'

type Side = 'front' | 'back'
type Draft = { front: string; back: string; mutationId: string }

const LIMITS: Record<Side, number> = { front: 4000, back: 8000 }
/** Key caps are printed the same in every language. */
const KEY_NAMES = { flip: 'Tab', close: 'Esc' }

const blankDraft = (): Draft => ({ front: '', back: '', mutationId: randomId() })

const validDraft = (value: unknown): value is Draft =>
  !!value &&
  typeof value === 'object' &&
  ['front', 'back', 'mutationId'].every((key) => typeof (value as Record<string, unknown>)[key] === 'string')

/**
 * Writing cards like on paper: the front, turn it over, the back, and a blank
 * card follows. With `editing` the same card changes an existing one.
 */
export function CardWriter({
  deckId,
  editing,
  onClose,
}: {
  deckId: number
  editing: StudyCard | null
  onClose: () => void
}) {
  const { t } = useT('study')
  const canWrite = useWritableHost()
  const [initial] = useState<Draft>(() =>
    editing?.editable ? { ...editing.editable, mutationId: randomId() } : blankDraft(),
  )
  // A half written card survives leaving the writer.
  const [draft, setDraft] = useWorkspaceState<Draft>(
    editing ? `deck-writer:card:${editing.id}` : `deck-writer:deck:${deckId}`,
    initial,
    { persist: false, valid: validDraft },
  )
  const [side, setSide] = useState<Side>('front')
  const [added, setAdded] = useState(0)
  const { busy, error, setError, run } = useBusyAction()
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    field.current?.focus()
  }, [side, added])

  async function create() {
    try {
      await request(`/api/anki/study/decks/${deckId}/cards`, {
        method: 'POST',
        body: JSON.stringify({ mutation_id: draft.mutationId, front: draft.front, back: draft.back }),
      })
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        // An earlier version arrived under this key; the changed text becomes its own card.
        setDraft({ ...draft, mutationId: randomId() })
        throw new Error(t('writerConflict'), { cause })
      }
      throw new Error(t('writerFailed'), { cause })
    }
    setDraft(blankDraft())
    setSide('front')
    setAdded((count) => count + 1)
  }

  async function update(card: StudyCard) {
    try {
      await request(`/api/anki/study/cards/${card.id}`, {
        method: 'PUT',
        body: JSON.stringify({ front: draft.front, back: draft.back, plain: true }),
      })
    } catch (cause) {
      throw new Error(t('saveCardFailed'), { cause })
    }
  }

  async function submit() {
    if (busy || !canWrite) return
    const missing = (['front', 'back'] as const).find((name) => !draft[name].trim())
    if (missing) {
      setSide(missing)
      setError(t(missing === 'front' ? 'writerMissingFront' : 'writerMissingBack'))
      return
    }
    const saved = await run(() => (editing ? update(editing) : create()))
    if (!saved) return
    refreshCardBrowsers()
    void invalidateStudyReads(queryClient)
    if (editing) close()
  }

  /** A half written new card is kept; cancelled changes to an existing card are discarded. */
  function close() {
    if (editing) setDraft(initial)
    onClose()
  }

  const flip = () => setSide((current) => (current === 'front' ? 'back' : 'front'))

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void submit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab' && !event.ctrlKey && !event.altKey) {
      // Tab turns the card forwards, Shift+Tab backwards; past either end focus moves on.
      if ((side === 'front') !== event.shiftKey) {
        event.preventDefault()
        flip()
      }
    }
  }

  const label = side === 'front' ? t('frontLabel') : t('backLabel')

  return (
    <section className="card-writer" aria-labelledby="card-writer-title">
      <div className="card-writer-head">
        <h2 id="card-writer-title">{t(editing ? 'writerEdit' : 'writerNew')}</h2>
        {!editing && added > 0 && (
          <p className="card-writer-added" role="status">
            <Check size={14} aria-hidden="true" />
            {t('writerAdded', { count: added })}
          </p>
        )}
      </div>
      <div className="card-writer-card" data-side={side} key={`${added}:${side}`}>
        <div className="card-writer-label">
          <label htmlFor="card-writer-field">{label}</label>
          <span aria-hidden="true">{t('writerSide', { side: side === 'front' ? 1 : 2 })}</span>
        </div>
        {side === 'back' && draft.front.trim() && <p className="card-writer-context">{draft.front}</p>}
        <textarea
          id="card-writer-field"
          ref={field}
          value={draft[side]}
          maxLength={LIMITS[side]}
          readOnly={busy}
          placeholder={t(side === 'front' ? 'writerFrontPlaceholder' : 'writerBackPlaceholder')}
          aria-describedby="card-writer-hint"
          onChange={(event) => {
            setError('')
            setDraft({ ...draft, [side]: event.target.value })
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="card-writer-actions">
        <Button variant="outline" onClick={flip}>
          <RotateCw size={14} aria-hidden="true" />
          {t('writerFlip')} <kbd>{KEY_NAMES.flip}</kbd>
        </Button>
        <Button disabled={!canWrite || busy} onClick={() => void submit()}>
          {t(editing ? 'writerSave' : 'writerAdd')} <kbd>{t('writerSubmitKeys')}</kbd>
        </Button>
        <Button variant="ghost" onClick={close}>
          {t(editing ? 'cancel' : 'writerDone')} <kbd>{KEY_NAMES.close}</kbd>
        </Button>
      </div>
      <p id="card-writer-hint" className="card-writer-hint">
        {canWrite ? t('writerHint') : t('writerReadOnly')}
      </p>
      {error && (
        <p role="alert" className="card-writer-error">
          {error}
        </p>
      )}
    </section>
  )
}
