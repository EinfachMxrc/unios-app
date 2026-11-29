// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Copy, ExternalLink, Trash2, X } from 'lucide-react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { TrashUndo, type Trashed } from '@/components/TrashUndo'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useWorkspaceTabNavigation } from '@/hooks/useWorkspaceTabNavigation'
import { useT } from '@/i18n/useT'
import { entryAt, entryFromPath, type EntryTarget, type TrashableEntry } from '@/lib/entryRef'
import { moveToTrash } from '@/lib/trash'
import { workingNoteDraftFor } from '@/noteDraft'
import { closeWorkspaceTab, workspaceTabsSnapshot } from '@/lib/workspaceTabs'
import './EntryContextMenu.css'

type Menu = EntryTarget & { x: number; y: number }

const MARGIN = 8
const NOTICE_MS = 4000
const HOME_OF: Record<TrashableEntry['kind'], string> = { note: '/notes', jot: '/jots', task: '/deadlines#tasks' }

const sameEntry = (path: string, entry: TrashableEntry) => entryFromPath(path)?.id === entry.id

/** Right click (or Shift+F10) on rows, cards, tabs and links. */
export function EntryContextMenu() {
  const { t } = useT('entry')
  const { t: shell } = useT('shell')
  const { t: trashText } = useT('trash')
  const navigation = useWorkspaceTabNavigation()
  const navigate = useNavigate()
  const location = useLocation()
  const canWrite = useWritableHost()
  const [menu, setMenu] = useState<Menu | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null)
  const [trashed, setTrashed] = useState<Trashed | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const open = (event: MouseEvent) => {
      // Shift keeps the browser's own menu within reach.
      if (event.defaultPrevented || event.shiftKey || !(event.target instanceof Element)) return
      const found = entryAt(event.target, window.location.origin)
      if (!found) return
      event.preventDefault()
      // The keyboard menu key reports no pointer position.
      const rect = found.anchor.getBoundingClientRect()
      const keyboard = event.clientX === 0 && event.clientY === 0
      setMenu({
        ...found,
        x: keyboard ? rect.left + 12 : event.clientX,
        y: keyboard ? rect.bottom : event.clientY,
      })
    }
    document.addEventListener('contextmenu', open)
    return () => document.removeEventListener('contextmenu', open)
  }, [])

  useLayoutEffect(() => {
    const box = panel.current
    if (!menu || !box) return
    box.style.left = `${Math.max(MARGIN, Math.min(menu.x, window.innerWidth - box.offsetWidth - MARGIN))}px`
    box.style.top = `${Math.max(MARGIN, Math.min(menu.y, window.innerHeight - box.offsetHeight - MARGIN))}px`
    box.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const outside = (event: Event) => {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return
      setMenu(null)
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', outside, true)
    window.addEventListener('resize', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', outside)
    }
  }, [menu])

  useEffect(() => {
    if (!notice || notice.tone === 'error') return
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  function close(restoreFocus: boolean) {
    if (restoreFocus) menu?.anchor.focus()
    setMenu(null)
  }

  function keys(event: ReactKeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      close(true)
      return
    }
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const at = items.indexOf(document.activeElement as HTMLElement)
    const next =
      event.key === 'ArrowDown'
        ? at + 1
        : event.key === 'ArrowUp'
          ? at - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : null
    if (next === null || !items.length) return
    event.preventDefault()
    items[(next + items.length) % items.length].focus()
  }

  async function copy(to: string) {
    close(true)
    setTrashed(null)
    try {
      await navigator.clipboard.writeText(new URL(to, window.location.origin).href)
      setNotice({ tone: 'success', message: t('linkCopied') })
    } catch {
      setNotice({ tone: 'error', message: t('copyFailed') })
    }
  }

  async function trash(entry: TrashableEntry, title: string) {
    close(true)
    setNotice(null)
    setTrashed(null)
    // The note page holds this button back too: unsaved text has to reach the host first.
    if (entry.kind === 'note' && workingNoteDraftFor(entry.id)) {
      setNotice({ tone: 'error', message: t('unsavedNote') })
      return
    }
    try {
      await moveToTrash(entry.kind, entry.id)
    } catch (cause) {
      setNotice({ tone: 'error', message: trashText('failed', { reason: extractApiErrorMessage(cause) }) })
      return
    }
    setTrashed({ ...entry, title })
    // Tabs on the removed entry would only show that it is gone.
    const tabs = workspaceTabsSnapshot()
    for (const tab of tabs.items) if (tab.id !== tabs.active && sameEntry(tab.to, entry)) closeWorkspaceTab(tab.id)
    if (sameEntry(`${location.pathname}${location.search}${location.hash}`, entry))
      navigate(HOME_OF[entry.kind], { replace: true })
  }

  function closeOthers(keep: string) {
    close(false)
    for (const tab of workspaceTabsSnapshot().items) if (tab.id !== keep) closeWorkspaceTab(tab.id)
    navigation.select(keep, true)
  }

  const entry = menu?.trash
  const tabCount = menu?.tabId ? workspaceTabsSnapshot().items.length : 0
  return createPortal(
    <>
      {menu && (
        <div
          ref={panel}
          className="entry-menu"
          role="menu"
          aria-label={t('menuLabel', { title: menu.title })}
          onKeyDown={keys}
          onContextMenu={(event) => event.preventDefault()}
        >
          {!menu.tabId && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                navigation.open(menu.to)
                setMenu(null)
              }}
            >
              <ExternalLink size={14} aria-hidden="true" />
              {shell('openInWorkspaceTab')}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => void copy(menu.to)}>
            <Copy size={14} aria-hidden="true" />
            {t('copyLink')}
          </button>
          {menu.tabId && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  navigation.close(menu.tabId!)
                  setMenu(null)
                }}
              >
                <X size={14} aria-hidden="true" />
                {t('closeTab')}
              </button>
              {tabCount > 1 && (
                <button type="button" role="menuitem" onClick={() => closeOthers(menu.tabId!)}>
                  <X size={14} aria-hidden="true" />
                  {t('closeOtherTabs')}
                </button>
              )}
            </>
          )}
          {entry && canWrite && (
            <button
              type="button"
              role="menuitem"
              className="entry-menu-danger"
              onClick={() => void trash(entry, menu.title)}
            >
              <Trash2 size={14} aria-hidden="true" />
              {trashText('moveToTrash')}
            </button>
          )}
        </div>
      )}
      {(notice || trashed) && (
        <div className="entry-menu-notice">
          {notice && <ActionFeedback tone={notice.tone} message={notice.message} />}
          {trashed && (
            <TrashUndo item={trashed} onDismiss={() => setTrashed(null)} onRestored={() => setTrashed(null)} />
          )}
          <button type="button" aria-label={t('dismissNotice')} onClick={() => (setNotice(null), setTrashed(null))}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </>,
    document.body,
  )
}
