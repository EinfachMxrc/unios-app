// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * Which study entry a row, card, tab or link stands for. Context menus use this
 * to open it in a new tab, copy its link and move it to the trash.
 */
import type { TrashKind } from '@/lib/trash'
import { inAppTarget, withCitedQuote } from '@/lib/inAppLinks'
import { tabTarget, workspaceTabsSnapshot } from '@/lib/workspaceTabs'

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

export type TrashableEntry = { kind: TrashKind; id: string }

export type EntryTarget = {
  /** App screen the entry opens at. */
  to: string
  title: string
  trash?: TrashableEntry
  /** Set when the pointer was on a workspace tab. */
  tabId?: string
  /** Element that gets the focus back when the menu closes. */
  anchor: HTMLElement
}

export function entryPath(kind: TrashKind, id: string): string {
  const safe = encodeURIComponent(id)
  return kind === 'note' ? `/notes?id=${safe}` : kind === 'task' ? `/tasks/${safe}` : `/jots#jot-${safe}`
}

/** The trashable entry an app path points at, if it points at exactly one. */
export function entryFromPath(path: string): TrashableEntry | undefined {
  const url = new URL(path, 'https://unios.invalid')
  const found: [TrashKind, string | null | undefined] =
    url.pathname === '/notes'
      ? ['note', url.searchParams.get('id')]
      : url.pathname === '/jots'
        ? ['jot', /^#jot-(.+)$/.exec(url.hash)?.[1]]
        : ['task', /^\/tasks\/([^/]+)$/.exec(url.pathname)?.[1]]
  const [kind, id] = found
  return id && UUID.test(id) ? { kind, id } : undefined
}

function parseEntry(value: string): TrashableEntry | undefined {
  const [kind, id] = value.split(':', 2)
  return (kind === 'note' || kind === 'jot' || kind === 'task') && id && UUID.test(id) ? { kind, id } : undefined
}

function label(element: HTMLElement): string {
  const named = element.dataset.entryTitle || element.querySelector('strong')?.textContent
  const text = named || element.textContent || element.getAttribute('aria-label') || ''
  return text.replace(/\s+/g, ' ').trim().slice(0, 120)
}

/** A modal dialog would cover the menu or swallow its clicks. */
function insideModal(target: Element): boolean {
  if (target.closest('dialog')) return true
  return document.body.style.pointerEvents === 'none' && !!target.closest('[role="dialog"], [role="alertdialog"]')
}

/** Fields and selected text keep the browser's own menu, so copy and paste still work. */
function keepsNativeMenu(target: Element): boolean {
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return true
  // macOS selects the word under a right click, so on controls a selection says nothing.
  if (target.closest('a, button')) return false
  const selection = window.getSelection()
  return !!selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(target)
}

/**
 * Rows mark themselves with `data-entry="note:<id>"` (trashable) or
 * `data-entry-path="/material/4"` (open and copy only); links need no marker.
 * The innermost of these wins.
 */
export function entryAt(target: Element, origin: string): EntryTarget | null {
  if (insideModal(target)) return null
  const tab = target.closest<HTMLElement>('[data-workspace-tab-id]')
  if (tab) {
    const item = workspaceTabsSnapshot().items.find((row) => row.id === tab.dataset.workspaceTabId)
    if (!item) return null
    return {
      to: item.to,
      title: label(tab),
      trash: entryFromPath(item.to),
      tabId: item.id,
      anchor: tab.querySelector<HTMLElement>('button') ?? tab,
    }
  }
  if (keepsNativeMenu(target)) return null
  const element = target.closest<HTMLElement>('[data-entry], [data-entry-path], a[href]')
  if (!element) return null
  if (element.dataset.entry) {
    const entry = parseEntry(element.dataset.entry)
    if (!entry) return null
    const anchor = element.matches('button, a') ? element : (element.querySelector<HTMLElement>('button, a') ?? element)
    return { to: entryPath(entry.kind, entry.id), title: label(element), trash: entry, anchor }
  }
  if (element.dataset.entryPath) {
    const to = tabTarget(element.dataset.entryPath)
    const anchor = element.querySelector<HTMLElement>('a, button') ?? element
    return to ? { to, title: label(element), anchor } : null
  }
  if (!(element instanceof HTMLAnchorElement)) return null
  const to = inAppTarget(
    element,
    { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false },
    { desktop: true, origin },
  )
  if (!to || !tabTarget(to)) return null
  return { to: withCitedQuote(to, element), title: label(element), trash: entryFromPath(to), anchor: element }
}
