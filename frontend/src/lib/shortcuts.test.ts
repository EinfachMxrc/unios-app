// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chordFromEvent,
  formatShortcut,
  matchesChord,
  matchesShortcut,
  resetAllShortcuts,
  resetShortcut,
  resolveShortcut,
  setShortcut,
  SHORTCUT_STORAGE_KEY,
  shortcutIds,
  shortcutProblem,
  type KeyEventLike,
} from './shortcuts'

const press = (key: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key,
  code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
})
const names = { ctrl: 'Strg', shift: 'Umschalt', alt: 'Alt', space: 'Leertaste', enter: 'Eingabe', escape: 'Esc' }

afterEach(() => resetAllShortcuts())

describe('default bindings', () => {
  it('keeps the keys UniOS had before they could be changed', () => {
    expect(Object.fromEntries(shortcutIds.map((id) => [id, resolveShortcut(id)]))).toEqual({
      'palette.open': 'Mod+K',
      'palette.capture': 'Mod+Alt+N',
      'palette.actions': '/',
      'note.new': 'N',
      'sidebar.toggle': 'Mod+\\',
      'history.back': 'Ctrl+ArrowLeft',
      'history.forward': 'Ctrl+ArrowRight',
      'list.next': 'J',
      'list.previous': 'K',
      'tabs.new': 'Mod+T',
      'tabs.reopen': 'Mod+Shift+T',
      'tabs.close': 'Mod+W',
      'reader.jumpToPage': 'G',
      'reader.noteBeside': 'Mod+Shift+B',
    })
  })

  it('accepts Ctrl or Command for the palette, but not the bare letter', () => {
    expect(matchesShortcut(press('k', { ctrlKey: true }), 'palette.open')).toBe(true)
    expect(matchesShortcut(press('k', { metaKey: true }), 'palette.open')).toBe(true)
    expect(matchesShortcut(press('k'), 'palette.open')).toBe(false)
    expect(matchesShortcut(press('k'), 'list.previous')).toBe(true)
    expect(matchesShortcut(press('K', { shiftKey: true }), 'list.previous')).toBe(true)
    expect(matchesShortcut(press('k', { ctrlKey: true }), 'list.previous')).toBe(false)
  })

  it('leaves AltGr characters alone and reads the Mac dead key by its position', () => {
    expect(matchesShortcut(press('n', { ctrlKey: true, altKey: true }), 'palette.capture')).toBe(true)
    expect(matchesShortcut(press('ń', { code: 'KeyN', ctrlKey: true, altKey: true }), 'palette.capture')).toBe(false)
    expect(matchesShortcut(press('Dead', { code: 'KeyN', metaKey: true, altKey: true }), 'palette.capture')).toBe(true)
  })

  it('toggles the sidebar with the backslash a German layout types through AltGr', () => {
    expect(matchesShortcut(press('\\', { ctrlKey: true }), 'sidebar.toggle')).toBe(true)
    expect(matchesShortcut(press('\\', { ctrlKey: true, altKey: true }), 'sidebar.toggle')).toBe(true)
    expect(matchesShortcut(press('\\'), 'sidebar.toggle')).toBe(false)
  })

  it('accepts the slash of a German layout, which needs Shift', () => {
    expect(matchesShortcut(press('/', { shiftKey: true }), 'palette.actions')).toBe(true)
    expect(matchesShortcut(press('/', { ctrlKey: true }), 'palette.actions')).toBe(false)
  })

  it('goes back with Ctrl only, because Command and arrows move the caret on a Mac', () => {
    expect(matchesShortcut(press('ArrowLeft', { ctrlKey: true }), 'history.back')).toBe(true)
    expect(matchesShortcut(press('ArrowLeft', { metaKey: true }), 'history.back')).toBe(false)
    expect(matchesShortcut(press('ArrowLeft', { ctrlKey: true, shiftKey: true }), 'history.back')).toBe(false)
  })

  it('keeps the reader split toggle on any keyboard layout', () => {
    const base = press('B', { code: 'KeyB', metaKey: true, shiftKey: true })
    expect(matchesShortcut(base, 'reader.noteBeside')).toBe(true)
    expect(matchesShortcut({ ...base, metaKey: false, ctrlKey: true }, 'reader.noteBeside')).toBe(true)
    // Dvorak reports the letter even when the physical key differs; Cyrillic only the position.
    expect(matchesShortcut({ ...base, code: 'KeyX', key: 'b' }, 'reader.noteBeside')).toBe(true)
    expect(matchesShortcut({ ...base, key: 'И' }, 'reader.noteBeside')).toBe(true)
    expect(matchesShortcut({ ...base, shiftKey: false }, 'reader.noteBeside')).toBe(false)
    expect(matchesShortcut({ ...base, altKey: true }, 'reader.noteBeside')).toBe(false)
    expect(matchesShortcut({ ...base, metaKey: false }, 'reader.noteBeside')).toBe(false)
  })

  it('separates new tab from reopening one', () => {
    const reopen = press('T', { ctrlKey: true, shiftKey: true })
    expect(matchesShortcut(reopen, 'tabs.reopen')).toBe(true)
    expect(matchesShortcut(reopen, 'tabs.new')).toBe(false)
  })
})

describe('recording a chord', () => {
  it('waits while only modifiers are held', () => {
    expect(chordFromEvent(press('Control', { ctrlKey: true }))).toBeNull()
    expect(chordFromEvent(press('Shift', { shiftKey: true }))).toBeNull()
  })

  it('writes chords the matcher understands', () => {
    for (const event of [
      press('p', { ctrlKey: true }),
      press('P', { ctrlKey: true, shiftKey: true }),
      press('ArrowLeft', { ctrlKey: true }),
      press('n', { ctrlKey: true, altKey: true }),
      press('x'),
      press('?', { shiftKey: true }),
    ]) {
      const chord = chordFromEvent(event)!
      expect(matchesChord(event, chord), chord).toBe(true)
    }
    expect(chordFromEvent(press('\\', { ctrlKey: true, altKey: true }))).toBe('Mod+\\')
  })
})

describe('own bindings', () => {
  it('stores only what differs and reads it back', () => {
    setShortcut('note.new', 'M')
    expect(JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY)!)).toEqual({ 'note.new': 'M' })
    expect(matchesShortcut(press('m'), 'note.new')).toBe(true)
    expect(matchesShortcut(press('n'), 'note.new')).toBe(false)
    resetShortcut('note.new')
    expect(JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY)!)).toEqual({})
  })

  it('removes a binding without bringing the default back', () => {
    setShortcut('list.next', null)
    expect(resolveShortcut('list.next')).toBeNull()
    expect(matchesShortcut(press('j'), 'list.next')).toBe(false)
  })

  it('names the owner of a taken key and frees it when the key is taken over', () => {
    expect(shortcutProblem('note.new', 'J')).toEqual({ reason: 'taken', by: ['list.next'] })
    setShortcut('note.new', 'J')
    expect(resolveShortcut('note.new')).toBe('J')
    expect(resolveShortcut('list.next')).toBeNull()
  })

  it('lets reader and app shortcuts clash, since both listen on a PDF page', () => {
    expect(shortcutProblem('reader.jumpToPage', 'N')).toEqual({ reason: 'taken', by: ['note.new'] })
  })

  it('refuses keys that would break typing or the clipboard', () => {
    expect(shortcutProblem('palette.open', 'P')).toEqual({ reason: 'needsModifier' })
    expect(shortcutProblem('note.new', 'Mod+M')).toEqual({ reason: 'singleKeyOnly' })
    expect(shortcutProblem('palette.open', 'Mod+C')).toEqual({ reason: 'reserved' })
    expect(shortcutProblem('reader.noteBeside', 'Mod+F')).toEqual({ reason: 'reserved' })
    setShortcut('palette.open', 'Mod+C')
    expect(resolveShortcut('palette.open')).toBe('Mod+K')
  })

  it('ignores damaged or unknown stored values', async () => {
    localStorage.setItem(
      SHORTCUT_STORAGE_KEY,
      JSON.stringify({ 'note.new': 'Mod+N', 'palette.open': 7, 'old.thing': 'X', 'list.next': 'M' }),
    )
    vi.resetModules()
    const fresh = await import('./shortcuts')
    expect(fresh.resolveShortcut('note.new')).toBe('N')
    expect(fresh.resolveShortcut('palette.open')).toBe('Mod+K')
    expect(fresh.resolveShortcut('list.next')).toBe('M')
    localStorage.clear()
  })
})

describe('labels', () => {
  it('writes keys the way each platform prints them', () => {
    expect(formatShortcut('Mod+K', names, false)).toBe('Strg K')
    expect(formatShortcut('Mod+Alt+N', names, false)).toBe('Strg Alt N')
    expect(formatShortcut('Mod+K', names, true)).toBe('⌘ K')
    expect(formatShortcut('Mod+Alt+N', names, true)).toBe('⌥⌘ N')
    expect(formatShortcut('Ctrl+ArrowLeft', names, false)).toBe('Strg ←')
    expect(formatShortcut('Mod++', names, false)).toBe('Strg +')
    expect(formatShortcut('/', names, false)).toBe('/')
  })
})
