// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearWorkspaceTabs, openWorkspaceTab, workspaceTabsSnapshot } from '@/lib/workspaceTabs'
import { keepDraft } from '@/noteDraft'
import { EntryContextMenu } from './EntryContextMenu'

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const mocks = vi.hoisted(() => ({
  canWrite: true,
  moveToTrash: vi.fn<(kind: string, id: string) => Promise<void>>(async () => undefined),
  writeText: vi.fn<(value: string) => Promise<void>>(async () => undefined),
}))
vi.mock('@/hooks/host', () => ({ useWritableHost: () => mocks.canWrite }))
vi.mock('@/lib/trash', () => ({ moveToTrash: mocks.moveToTrash, restoreFromTrash: vi.fn() }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string) => key
  return { useT: () => ({ t }) }
})

function Where() {
  const location = useLocation()
  return <output>{`${location.pathname}${location.search}`}</output>
}

function renderMenu(at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <ul>
        <li data-entry={`note:${ID}`} data-entry-title="Rekursion">
          <button type="button">Zeile</button>
        </li>
        <li data-entry-path="/material/4">
          <a href="/material/4">Skript</a>
        </li>
      </ul>
      <Where />
      <EntryContextMenu />
    </MemoryRouter>,
  )
}

const rightClick = (name: string) =>
  fireEvent.contextMenu(screen.getByText(name), { clientX: 20, clientY: 30, button: 2 })
const items = () => screen.queryAllByRole('menuitem').map((item) => item.textContent)

beforeEach(() => {
  mocks.canWrite = true
  mocks.moveToTrash.mockClear()
  mocks.writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: mocks.writeText } })
  clearWorkspaceTabs()
  localStorage.clear()
})
afterEach(cleanup)

it('offers open, copy and trash on an entry row and focuses the first action', () => {
  renderMenu()
  expect(rightClick('Zeile')).toBe(false)
  expect(items()).toEqual(['openInWorkspaceTab', 'copyLink', 'moveToTrash'])
  expect(document.activeElement?.textContent).toBe('openInWorkspaceTab')
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
  expect(document.activeElement?.textContent).toBe('moveToTrash')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('menu')).toBeNull()
  expect(document.activeElement?.textContent).toBe('Zeile')
})

it('has no trash action for material or on a read-only device', () => {
  renderMenu()
  rightClick('Skript')
  expect(items()).toEqual(['openInWorkspaceTab', 'copyLink'])
  cleanup()
  mocks.canWrite = false
  renderMenu()
  rightClick('Zeile')
  expect(items()).toEqual(['openInWorkspaceTab', 'copyLink'])
})

it('leaves Shift+right click to the browser', () => {
  renderMenu()
  expect(fireEvent.contextMenu(screen.getByText('Zeile'), { shiftKey: true })).toBe(true)
  expect(screen.queryByRole('menu')).toBeNull()
})

it('copies the full link of the entry', async () => {
  renderMenu()
  rightClick('Zeile')
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'copyLink' })))
  expect(mocks.writeText).toHaveBeenCalledWith(`${window.location.origin}/notes?id=${ID}`)
  expect(screen.getByText('linkCopied')).toBeTruthy()
})

it('keeps a note with unsaved text out of the trash', async () => {
  keepDraft({ noteId: ID, baseRevision: 1, baseTitle: 'Alt', baseBody: '', title: 'Neu', body: '' })
  renderMenu()
  rightClick('Zeile')
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'moveToTrash' })))
  expect(mocks.moveToTrash).not.toHaveBeenCalled()
  expect(screen.getByText('unsavedNote')).toBeTruthy()
})

it('moves the open entry to the trash, leaves its page and offers undo', async () => {
  openWorkspaceTab(`/notes?id=${ID}`)
  openWorkspaceTab('/courses')
  renderMenu(`/notes?id=${ID}`)
  rightClick('Zeile')
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'moveToTrash' })))
  expect(mocks.moveToTrash).toHaveBeenCalledWith('note', ID)
  expect(screen.getByRole('button', { name: 'undo' })).toBeTruthy()
  expect(document.querySelector('output')?.textContent).toBe('/notes')
  // The background tab on the removed note is gone.
  expect(workspaceTabsSnapshot().items.map((tab) => tab.to)).toEqual(['/courses'])
})
