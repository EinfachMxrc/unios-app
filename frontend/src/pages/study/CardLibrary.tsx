// SPDX-License-Identifier: AGPL-3.0-or-later

import { useSearchParams } from 'react-router-dom'
import { Library } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { useApi } from '@/api'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useWritableHost } from '@/hooks/host'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { StudyCard } from '@/studyTypes'
import { cardsPath, deckSearch, deckTitle } from './deckModel'
import { useCardEditor } from './useCardEditor'

const RESULT_LIMIT = 200

/** Search across the whole collection; its scope lives in the address so it can be linked. */
export function CardLibrary({ deckNames }: { deckNames: string[] }) {
  const { t } = useT('study')
  const [rememberedTab, setRememberedTab] = useWorkspaceState<'learn' | 'browse'>('cards:tab', 'learn')
  const [params, setParams] = useSearchParams()
  const requestedView = params.get('view')
  const open =
    (requestedView === 'learn' || requestedView === 'browse'
      ? requestedView
      : params.has('q') || params.has('deck')
        ? 'browse'
        : rememberedTab) === 'browse'
  const text = params.get('q') ?? ''
  const deck = params.get('deck') ?? ''
  // Group the user expression so OR cannot bypass the selected deck.
  const scoped = deck ? deckSearch(deck) : ''
  const query = scoped && text.trim() ? `${scoped} (${text.trim()})` : scoped || text.trim()
  const { data, reload, loading, error } = useApi<{ cards: StudyCard[] }>(cardsPath(query), { enabled: open })
  const canWrite = useWritableHost()
  const editor = useCardEditor(canWrite)

  function update(change: (next: URLSearchParams) => void, view: 'learn' | 'browse' = 'browse') {
    setRememberedTab(view)
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.set('view', view)
      change(next)
      return next
    })
  }

  function search(form: HTMLFormElement) {
    const fields = new FormData(form)
    const values = { q: String(fields.get('q') ?? '').trim(), deck: String(fields.get('deck') ?? '') }
    update((next) => {
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
    })
  }

  return (
    <section className="card-library">
      <Button variant="outline" onClick={() => update(() => undefined, open ? 'learn' : 'browse')} aria-expanded={open}>
        <Library size={15} aria-hidden="true" />
        {open ? t('closeCardBrowser') : t('openCardBrowser')}
      </Button>
      {open && (
        <div className="card-library-body">
          <h2>{t('cardBrowserTitle')}</h2>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              search(event.currentTarget)
            }}
          >
            <label className="grid gap-1 text-sm">
              {t('cardSearchLabel')}
              <Input
                key={JSON.stringify([text, deck])}
                type="search"
                name="q"
                defaultValue={text}
                placeholder={t('cardSearchPlaceholder')}
                aria-describedby="card-browser-search-hint"
              />
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                {t('cardDeckFilterLabel')}
                <select
                  className="native-select w-full"
                  name="deck"
                  value={deck}
                  onChange={(event) => {
                    if (event.currentTarget.form) search(event.currentTarget.form)
                  }}
                >
                  <option value="">{t('cardDeckFilterAll')}</option>
                  {deck && !deckNames.includes(deck) && <option value={deck}>{deck}</option>}
                  {deckNames.map((name) => (
                    <option value={name} key={name}>
                      {deckTitle(name)}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" variant="outline">
                {t('cardSearchButton')}
              </Button>
              {(text || deck) && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={(event) => {
                    event.currentTarget.form?.reset()
                    update((next) => {
                      next.delete('q')
                      next.delete('deck')
                    })
                  }}
                >
                  {t('cardSearchReset')}
                </Button>
              )}
            </div>
            <p id="card-browser-search-hint" className="muted-text text-sm">
              {t('cardSearchHint')}
            </p>
          </form>
          {editor.error && (
            <p role="alert" className="text-sm text-destructive">
              {editor.error}
            </p>
          )}
          {loading && !data ? (
            <Loading variant="rows" />
          ) : error && !data ? (
            <Failure message={error} retry={reload} />
          ) : (
            data && (
              <>
                <p className="muted-text text-sm" role="status">
                  {t('cardSearchResultCount', { count: data.cards.length })}
                </p>
                {data.cards.length >= RESULT_LIMIT && <p className="muted-text text-sm">{t('cardSearchLimitHint')}</p>}
                <div className="row-list">
                  {data.cards.map((card) => (
                    <div className="data-row" key={card.id}>
                      <div className="flex-1">
                        <strong>{card.editable?.front ?? card.front}</strong>
                        <p className="row-subtitle">
                          {t('cardMeta', { deck: deckTitle(card.deck), tags: card.tags.join(', ') })}
                          {!card.editable && ` · ${t('cardFormatted')}`}
                        </p>
                        {editor.editing === card.id && (
                          <div className="mt-3 grid gap-2">
                            <textarea
                              className="native-select min-h-20 w-full"
                              value={editor.front}
                              onChange={(event) => editor.change('front', event.target.value)}
                              aria-label={t('frontLabel')}
                            />
                            <textarea
                              className="native-select min-h-20 w-full"
                              value={editor.back}
                              onChange={(event) => editor.change('back', event.target.value)}
                              aria-label={t('backLabel')}
                            />
                            <Button disabled={!canWrite || editor.busy} onClick={() => void editor.save()}>
                              {t('saveCard')}
                            </Button>
                          </div>
                        )}
                      </div>
                      {card.editable && (
                        <Button size="sm" variant="ghost" onClick={() => editor.open(card)}>
                          {t('editCard')}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                {!data.cards.length && (
                  <Empty
                    title={t(text || deck ? 'cardSearchEmptyTitle' : 'noCardsTitle')}
                    text={t(text || deck ? 'cardSearchEmptyText' : 'noCardsText')}
                  />
                )}
              </>
            )
          )}
        </div>
      )}
    </section>
  )
}
