// SPDX-License-Identifier: AGPL-3.0-or-later

import './CommandPalette.css'
import '@/components/search/search.css'

import { useContext, useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n/useT'
import { Search as SearchIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { request } from '@/api'
import type { SystemResponse } from '@/types'
import { areaForPath } from '@/components/sidebarCatalog'
import { useRecentObjects } from '@/lib/recentObjects'
import { useWorkspaceState } from '@/lib/workspaceState'
import { HostContext } from '@/hooks/host'
import { JotCapture } from '@/components/JotCapture'
import { useMoodleRefresh } from '@/hooks/useMoodleRefresh'
import { useHostOnline } from '@/hostAvailability'
import { usePreferences } from '@/preferences'
import { RegistryActions } from '@/components/RegistryActions'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { SearchField } from '@/components/search/SearchField'
import { TypeTabs, nextGroup } from '@/components/search/TypeTabs'
import { useListHighlight } from '@/components/search/useListHighlight'
import { useOpenTarget } from '@/components/search/useOpenTarget'
import {
  useFilterInput,
  useFilterSources,
  useHiddenKinds,
  useOfflineIndex,
  useSearchResults,
} from '@/components/search/useSearch'
import {
  SEARCH_GROUPS,
  resultsPageParams,
  type SearchGroup,
  type SearchHit,
  type SearchInput,
} from '@/components/search/searchModel'
import { KEYS, PaletteFooter, isMac } from './CommandPaletteParts'
import { PaletteList } from './palette/PaletteList'
import { usePaletteCommands } from './palette/usePaletteCommands'
import { usePaletteSections, type PaletteMode } from './palette/usePaletteSections'

type View = PaletteMode | 'capture'
type Panel = 'actions' | 'backup' | null

const LIST_ID = 'command-list'
// Full text waits for a short pause; quick open compares titles only and answers at once.
const SEARCH_DELAY = 120
const RESULT_LIMIT = 40
const EMPTY: SearchInput = { text: '', chips: [] }
const isGroup = (value: unknown): value is SearchGroup | null =>
  value === null || SEARCH_GROUPS.includes(value as SearchGroup)

/**
 * Cmd/Ctrl+K searches everything, Cmd/Ctrl+P jumps by title, Cmd/Ctrl+Shift+P
 * runs commands; Cmd/Ctrl+Alt+N captures a thought without leaving the page.
 */
export function CommandPalette() {
  const preferences = usePreferences()
  const { t } = useT('commandPalette')
  const searchable = preferences.modules.search
  const triggerText = t(searchable ? 'triggerText' : 'navigationText')
  const shortcutHint = t(isMac() ? 'shortcutHintMac' : 'shortcutHintOther')
  const [open, setOpen] = useWorkspaceState('palette:open', false, { persist: false })
  const [view, setView] = useWorkspaceState<View>('palette:view', 'search', { persist: false })
  // Kept outside the dialog content: a page that finishes loading behind the open
  // palette rebuilds it, and the typed words must survive that.
  const [input, setInput] = useWorkspaceState<SearchInput>('palette:input', EMPTY, { persist: false })
  const [group, setGroup] = useWorkspaceState<SearchGroup | null>('palette:group', null, {
    persist: false,
    valid: isGroup,
  })
  const [actionsRequested, setActionsRequested] = useState(false)
  const returnFocus = useRef<HTMLElement | null>(null)
  const escape = useRef<() => boolean>(() => false)

  useEffect(() => {
    function show(next: View) {
      if (!open) {
        setInput(EMPTY)
        setGroup(null)
      }
      setView(next)
      setOpen(true)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      const target: View | null =
        key === 'k' ? 'search' : key === 'p' && !event.altKey ? (event.shiftKey ? 'commands' : 'quick') : null
      if (target) {
        // Also keeps the browser from opening its print dialog.
        event.preventDefault()
        // The same shortcut closes again; another one switches the view.
        if (open && view === target) setOpen(false)
        else show(target)
      }
      // event.code, because Option+N on a Mac types a dead key instead of "n".
      // Windows reports AltGr as Ctrl+Alt; a layout that types another character there keeps it.
      const typesN = event.metaKey || key === 'n'
      if (event.altKey && !event.shiftKey && event.code === 'KeyN' && typesN) {
        event.preventDefault()
        show('capture')
      }
    }
    const actions = () => {
      setActionsRequested(true)
      show('commands')
    }
    const search = () => show('search')
    window.addEventListener('unios:open-search', search)
    window.addEventListener('unios:actions', actions)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('unios:open-search', search)
      window.removeEventListener('unios:actions', actions)
    }
  }, [open, view, setOpen, setView, setInput, setGroup])

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setView('search')
          setInput(EMPTY)
          setGroup(null)
        } else setActionsRequested(false)
        setOpen(next)
      }}
    >
      <Dialog.Trigger asChild>
        <Button variant="outline" className="top-search-trigger" title={t('openButtonTitle')}>
          <SearchIcon size={17} aria-hidden="true" /> <span>{triggerText}</span> <kbd>{shortcutHint}</kbd>{' '}
          <span className="sr-only">{t('openButtonLabel')}</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="command-overlay" />
        <Dialog.Content
          className="command-dialog"
          aria-describedby="command-description"
          onOpenAutoFocus={(event) => {
            returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
            event.preventDefault()
            // The capture field takes over once it is ready; on a read-only device it
            // never is, so the dialog itself holds the focus until then.
            const dialog = event.currentTarget as HTMLElement
            ;(dialog.querySelector<HTMLElement>('[role="combobox"]') ?? dialog).focus()
          }}
          onCloseAutoFocus={(event) => {
            if (returnFocus.current?.isConnected && returnFocus.current.getClientRects().length > 0) {
              event.preventDefault()
              returnFocus.current.focus({ preventScroll: true })
            }
          }}
          onEscapeKeyDown={(event) => {
            // The first Escape closes open filter suggestions, the next one the palette.
            if (escape.current()) event.preventDefault()
          }}
        >
          <Dialog.Title className="sr-only">{t('title')}</Dialog.Title>
          <Dialog.Description id="command-description" className="sr-only">
            {t('description')}
          </Dialog.Description>
          <PaletteBody
            view={view}
            onView={setView}
            input={input}
            setInput={setInput}
            group={group}
            setGroup={setGroup}
            close={() => setOpen(false)}
            actionsRequested={actionsRequested}
            escape={escape}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The content of the open palette. */
function PaletteBody({
  view,
  onView,
  input,
  setInput,
  group,
  setGroup,
  close,
  actionsRequested,
  escape,
}: {
  view: View
  onView: (view: View) => void
  input: SearchInput
  setInput: (input: SearchInput) => void
  group: SearchGroup | null
  setGroup: (group: SearchGroup | null) => void
  close: () => void
  actionsRequested: boolean
  escape: { current: () => boolean }
}) {
  const follow = useOpenTarget()
  const host = useContext(HostContext)
  const online = useHostOnline()
  const preferences = usePreferences()
  const searchable = preferences.modules.search
  const { t } = useT('commandPalette')
  const { t: tSearch } = useT('search')
  const inputRef = useRef<HTMLInputElement>(null)
  const [panel, setPanel] = useState<Panel>(actionsRequested ? 'actions' : null)
  const [system, setSystem] = useState<SystemResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (actionsRequested) setPanel('actions')
  }, [actionsRequested])
  useEffect(() => {
    const controller = new AbortController()
    request<SystemResponse>('/api/system', { signal: controller.signal })
      .then(setSystem)
      .catch((cause) => {
        if (!controller.signal.aborted) setMessage(extractApiErrorMessage(cause))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])
  // Only on a view change: on opening, the dialog moves the focus itself, after it
  // has remembered where to return to.
  const shownView = useRef(view)
  useEffect(() => {
    if (shownView.current === view) return
    shownView.current = view
    if (view !== 'capture') inputRef.current?.focus()
  }, [view])

  const sync = useMoodleRefresh()
  const [syncRequested, setSyncRequested] = useState(false)
  useEffect(() => {
    if (syncRequested && sync.result)
      setMessage(sync.result === 'success' ? t('syncSuccess') : t('syncFinishedCheckStatus'))
  }, [syncRequested, sync.result, t])
  const canSync = Boolean(online && host?.mode === 'host' && system?.moodle_configured && !sync.busy)

  function openTarget(to: string, newTab: boolean) {
    if (!follow(to, newTab, close)) setMessage(t('tooManyTabs'))
  }

  const mode: PaletteMode = view === 'capture' ? 'search' : view
  // The palette only reads the saved text; the results page is what keeps it up to date.
  const offlineIndex = useOfflineIndex(false)
  const sources = useFilterSources(offlineIndex.data)
  const filters = useFilterInput(input, setInput, sources, setGroup)
  const hidden = useHiddenKinds()
  const finding = searchable && view !== 'capture' && mode !== 'commands'
  const asked = finding
    ? {
        text: filters.query,
        chips: input.chips,
        group: mode === 'search' ? group : null,
        titlesOnly: mode === 'quick',
        exclude: hidden,
        limit: RESULT_LIMIT,
      }
    : null
  const search = useSearchResults(asked, offlineIndex.data, mode === 'quick' ? 0 : SEARCH_DELAY)

  const recents = useRecentObjects().filter((item) => {
    const area = areaForPath(item.to.split('?')[0])
    return area && (!area.module || preferences.modules[area.module])
  })
  const commands = usePaletteCommands({
    open: openTarget,
    showActions: () => setPanel('actions'),
    confirmBackup: () => setPanel('backup'),
    capture: () => onView('capture'),
    sync: () => {
      if (!canSync) return
      setMessage('')
      setSyncRequested(true)
      sync.refresh()
    },
    canSync,
    syncing: sync.busy,
    hasRecents: recents.length > 0,
  })
  function openResults(newTab: boolean) {
    const params = resultsPageParams({ text: filters.query.trim(), chips: input.chips, group })
    openTarget(`/search?${params.toString()}`, newTab)
  }
  const sections = usePaletteSections({
    mode,
    input,
    query: filters.query,
    group,
    suggestions: filters.suggestions,
    result: search.data,
    commands,
    recents,
    searchable,
    open: openTarget,
    openHit: (hit: SearchHit, newTab) => openTarget(hit.href, newTab),
    openResults,
    pick: filters.pick,
  })
  const rows = sections.flatMap((section) => section.rows)
  const highlight = useListHighlight(rows.map((row) => row.id))
  const [moved, setMoved] = useState(false)

  // Enter pressed before the answer arrived opens the best hit of what was typed, not an older one.
  const waiting = useRef<{ newTab: boolean } | null>(null)
  useEffect(() => {
    if (!waiting.current || !search.fresh) return
    const { newTab } = waiting.current
    waiting.current = null
    rows[0]?.run(newTab)
  })
  escape.current = () => {
    if (!filters.suggestions.length) return false
    filters.dismiss()
    return true
  }
  function change(next: () => void) {
    waiting.current = null
    setMoved(false)
    next()
  }

  const status =
    message ||
    (search.offline && finding ? tSearch('offlineSearching') : '') ||
    (loading ? t('checkingConnection') : !system ? t('connectionUnknown') : '')
  const typed = filters.query.trim()
  const asking = Boolean(typed) || input.chips.length > 0
  const nothing = asking && search.fresh && !filters.suggestions.length

  return (
    <>
      <div className="command-search">
        {view === 'capture' ? (
          <p className="command-heading">
            {t('quickCapture')} <kbd>{t(isMac() ? 'captureShortcutMac' : 'captureShortcutOther')}</kbd>
          </p>
        ) : (
          <SearchField
            inputRef={inputRef}
            label={t(mode === 'commands' ? 'inputLabel' : mode === 'quick' ? 'quickLabel' : 'searchLabel')}
            placeholder={t(
              mode === 'commands'
                ? 'inputPlaceholder'
                : !searchable
                  ? 'navigationPlaceholder'
                  : mode === 'quick'
                    ? 'quickPlaceholder'
                    : 'searchPlaceholder',
            )}
            value={input.text}
            chips={mode === 'commands' ? [] : input.chips}
            list={{ id: LIST_ID, activeId: highlight.active }}
            onChange={(text) => change(() => (finding ? filters.change(text) : setInput({ text, chips: input.chips })))}
            onRemove={(chip) => change(() => filters.remove(chip))}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setMoved(true)
                highlight.move(event.key === 'ArrowDown' ? 1 : -1)
              } else if (event.key === 'Tab' && mode === 'search' && searchable && !filters.suggestions.length) {
                event.preventDefault()
                // The dialog's focus loop would otherwise still move the focus on Shift+Tab.
                event.stopPropagation()
                change(() => setGroup(nextGroup(group, event.shiftKey ? -1 : 1)))
              } else if (event.key === 'Backspace' && !input.text && input.chips.length) {
                event.preventDefault()
                change(filters.removeLast)
              } else if (event.key === 'Enter') {
                event.preventDefault()
                const newTab = event.ctrlKey || event.metaKey
                if (finding && !filters.suggestions.length && filters.finish()) return
                if (event.shiftKey && finding) return openResults(newTab)
                const row = rows.find((item) => item.id === highlight.active)
                if (!search.fresh && !moved && !row?.immediate) waiting.current = { newTab }
                else if (row && !row.disabled) row.run(newTab)
              }
            }}
          />
        )}
        <Dialog.Close asChild>
          <button type="button" className="command-close" aria-label={t('closeLabel')}>
            {KEYS.escape}
          </button>
        </Dialog.Close>
      </div>
      {view === 'capture' ? (
        <div className="command-capture">
          <JotCapture compact autoFocus />
        </div>
      ) : (
        <>
          {mode === 'search' && searchable && (
            <TypeTabs
              group={group}
              onGroup={(next) => change(() => setGroup(next))}
              result={asking ? search.data : null}
              listId={LIST_ID}
            />
          )}
          <PaletteList
            listId={LIST_ID}
            label={t(mode === 'commands' ? 'commandsLabel' : 'resultsLabel')}
            sections={sections}
            active={highlight.active}
            busy={!search.fresh}
            onPoint={(id) => {
              setMoved(true)
              highlight.point(id)
            }}
          >
            {search.error && (
              <p role="alert" className="command-empty">
                {tSearch('failed', { error: search.error })}
              </p>
            )}
            {finding && !search.fresh && !search.data && <p className="command-empty">{t('searching')}</p>}
            {nothing && finding && search.data && !search.data.hits.length && (
              <p className="command-empty" role="status">
                {tSearch('noResultsTitle')}
              </p>
            )}
            {search.data?.partial && finding && <p className="command-note">{tSearch('partial')}</p>}
            {!finding && !rows.length && <p className="command-empty">{t('noMatchingCommand')}</p>}
          </PaletteList>
        </>
      )}
      {panel === 'actions' && (
        <div className="command-panel">
          <RegistryActions />
        </div>
      )}
      {panel === 'backup' && (
        <section className="command-panel">
          <p>{t('backupConfirm')}</p>
          <Button
            disabled={!online || host?.mode !== 'host'}
            onClick={() => {
              void request('/api/jobs', { method: 'POST', body: JSON.stringify({ kind: 'backup', confirmed: true }) })
                .then(() => openTarget('/jobs', false))
                .catch((error) => setMessage(extractApiErrorMessage(error)))
            }}
          >
            {t('runAction')}
          </Button>
          <Button variant="ghost" onClick={() => setPanel(null)}>
            {t('closeLabel')}
          </Button>
        </section>
      )}
      <PaletteFooter mode={view} onMode={onView} searchable={searchable} status={status} />
    </>
  )
}
