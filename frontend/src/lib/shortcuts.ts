// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Every keyboard shortcut a student may rebind, with a stable id. Only the
 * choices that differ from the default are stored, so a changed default still
 * reaches everyone who never touched it. Handlers ask `matchesShortcut` instead
 * of comparing keys themselves.
 */
import { useSyncExternalStore } from 'react'

export const SHORTCUT_STORAGE_KEY = 'unios-shortcuts-v1'

export type ShortcutGroup = 'general' | 'navigation' | 'tabs' | 'reader'
/** Two shortcuts clash when they share a key and their places overlap. */
export type ShortcutScope = 'global' | 'reader'
/** `key` is a single typed key outside of text fields, `chord` needs Ctrl, ⌘ or Alt. */
export type ShortcutKind = 'key' | 'chord'

type Definition = { group: ShortcutGroup; scope: ShortcutScope; kind: ShortcutKind; keys: string }

export const shortcutDefinitions = {
  'palette.open': { group: 'general', scope: 'global', kind: 'chord', keys: 'Mod+K' },
  'palette.capture': { group: 'general', scope: 'global', kind: 'chord', keys: 'Mod+Alt+N' },
  'palette.actions': { group: 'general', scope: 'global', kind: 'key', keys: '/' },
  'note.new': { group: 'general', scope: 'global', kind: 'key', keys: 'N' },
  'sidebar.toggle': { group: 'navigation', scope: 'global', kind: 'chord', keys: 'Mod+\\' },
  'history.back': { group: 'navigation', scope: 'global', kind: 'chord', keys: 'Ctrl+ArrowLeft' },
  'history.forward': { group: 'navigation', scope: 'global', kind: 'chord', keys: 'Ctrl+ArrowRight' },
  'list.next': { group: 'navigation', scope: 'global', kind: 'key', keys: 'J' },
  'list.previous': { group: 'navigation', scope: 'global', kind: 'key', keys: 'K' },
  'tabs.new': { group: 'tabs', scope: 'global', kind: 'chord', keys: 'Mod+T' },
  'tabs.reopen': { group: 'tabs', scope: 'global', kind: 'chord', keys: 'Mod+Shift+T' },
  'tabs.close': { group: 'tabs', scope: 'global', kind: 'chord', keys: 'Mod+W' },
  'reader.jumpToPage': { group: 'reader', scope: 'reader', kind: 'key', keys: 'G' },
  'reader.noteBeside': { group: 'reader', scope: 'reader', kind: 'chord', keys: 'Mod+Shift+B' },
} as const satisfies Record<string, Definition>

export type ShortcutId = keyof typeof shortcutDefinitions
export const shortcutIds = Object.keys(shortcutDefinitions) as ShortcutId[]

export type FixedShortcutId =
  | 'paletteMove'
  | 'dialogClose'
  | 'tabsCycle'
  | 'readerSearch'
  | 'readerZoom'
  | 'studyReveal'
  | 'studyRate'
  | 'studyUndo'
  | 'editorFormat'
  | 'editorHistory'
  | 'editorFormula'
  | 'clipboard'
export type FixedGroup = ShortcutGroup | 'study' | 'editor'

/** Keys with their own listeners or platform meaning. Listed for reference, never rebindable. */
export const fixedShortcuts: { id: FixedShortcutId; group: FixedGroup; keys: string[] }[] = [
  { id: 'paletteMove', group: 'general', keys: ['ArrowUp', 'ArrowDown', 'Enter'] },
  { id: 'dialogClose', group: 'general', keys: ['Escape'] },
  { id: 'tabsCycle', group: 'tabs', keys: ['Ctrl+Tab', 'Ctrl+Shift+Tab'] },
  { id: 'readerSearch', group: 'reader', keys: ['Mod+F'] },
  { id: 'readerZoom', group: 'reader', keys: ['Mod++', 'Mod+-', 'Mod+0'] },
  { id: 'studyReveal', group: 'study', keys: ['Space', 'Enter'] },
  { id: 'studyRate', group: 'study', keys: ['1', '2', '3', '4'] },
  { id: 'studyUndo', group: 'study', keys: ['Z'] },
  { id: 'editorFormat', group: 'editor', keys: ['Mod+B', 'Mod+I', 'Mod+U'] },
  { id: 'editorHistory', group: 'editor', keys: ['Mod+Z', 'Mod+Shift+Z'] },
  { id: 'editorFormula', group: 'editor', keys: ['Mod+Shift+M'] },
  { id: 'clipboard', group: 'editor', keys: ['Mod+C', 'Mod+X', 'Mod+V', 'Mod+A'] },
]

/** Chords that always keep their platform or app meaning. */
const reserved: Record<ShortcutScope, string[]> = {
  global: ['Mod+C', 'Mod+X', 'Mod+V', 'Mod+A', 'Mod+Z', 'Mod+Shift+Z', 'Ctrl+Tab', 'Ctrl+Shift+Tab'],
  reader: ['Mod+F', 'Mod++', 'Mod+-', 'Mod+0', 'Mod+C', 'Mod+X', 'Mod+V', 'Mod+A', 'Mod+Z'],
}

export type KeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

type Chord = { mod: boolean; ctrl: boolean; alt: boolean; shift: boolean; key: string }

export function parseChord(value: string): Chord {
  // "Mod++" ends in the plus key itself.
  const plus = value.endsWith('++') || value === '+'
  const parts = (plus ? value.slice(0, -1) : value).split('+').filter(Boolean)
  const key = plus ? '+' : (parts.pop() ?? '')
  return {
    mod: parts.includes('Mod'),
    ctrl: parts.includes('Ctrl'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    key,
  }
}

const isLetterOrDigit = (key: string) => /^[A-Z0-9]$/.test(key)
const isSymbol = (key: string) => key.length === 1 && !isLetterOrDigit(key)

/**
 * The key a chord is compared with. With Alt held, a Mac types a dead key, so
 * ⌘ chords read the physical key. Without ⌘, Windows reports AltGr as Ctrl+Alt:
 * a layout that types another character there keeps it.
 */
function eventKey(event: KeyEventLike): string | null {
  if (event.altKey) {
    const physical = /^Key([A-Z])$/.exec(event.code ?? '')?.[1]
    if (physical && (event.metaKey || event.key.toUpperCase() === physical)) return physical
  }
  if (event.key === ' ') return 'Space'
  // A Cyrillic or Greek layout types another letter: the physical key names the shortcut.
  if (!event.altKey && event.key.length === 1 && event.key.charCodeAt(0) > 0x24f) {
    const physical = /^Key([A-Z])$/.exec(event.code ?? '')?.[1]
    if (physical) return physical
  }
  return event.key.length === 1 ? event.key.toUpperCase() : event.key
}

export function matchesChord(event: KeyEventLike, value: string): boolean {
  const chord = parseChord(value)
  if (chord.mod ? !(event.ctrlKey || event.metaKey) : chord.ctrl !== event.ctrlKey || event.metaKey) return false
  if (eventKey(event) !== chord.key.toUpperCase() && eventKey(event) !== chord.key) return false
  const bare = !chord.mod && !chord.ctrl && !chord.alt
  // A symbol already encodes Shift (and AltGr) in the typed character.
  if (isSymbol(chord.key)) return bare ? !event.altKey : true
  // A bare letter works with Caps Lock or Shift held.
  if (bare) return !event.altKey
  return chord.alt === event.altKey && chord.shift === event.shiftKey
}

/** The chord a key press stands for, or null while only modifiers are held. */
export function chordFromEvent(event: KeyEventLike): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(event.key)) {
    // A Mac Option chord arrives as a dead key; the physical key still names it.
    if (!(event.key === 'Dead' && event.metaKey)) return null
  }
  const key = eventKey(event)
  if (!key || key === 'Dead') return null
  const parts: string[] = []
  const modified = event.ctrlKey || event.metaKey || event.altKey
  if (event.ctrlKey || event.metaKey) parts.push(key.startsWith('Arrow') && !event.metaKey ? 'Ctrl' : 'Mod')
  // AltGr (Ctrl+Alt) only typed the symbol; it is not part of the chord.
  if (event.altKey && !(isSymbol(key) && event.ctrlKey)) parts.push('Alt')
  if (event.shiftKey && modified && !isSymbol(key)) parts.push('Shift')
  return [...parts, key].join('+')
}

export type ShortcutOverrides = Partial<Record<ShortcutId, string | null>>

function validKeys(id: ShortcutId, keys: string): boolean {
  const chord = parseChord(keys)
  const modified = chord.mod || chord.ctrl || chord.alt
  if (!chord.key) return false
  return shortcutDefinitions[id].kind === 'key' ? !modified && chord.key.length === 1 : modified
}

function read(): ShortcutOverrides {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY) ?? 'null')
    if (!saved || typeof saved !== 'object') return {}
    return Object.fromEntries(
      Object.entries(saved).filter(
        ([id, keys]) =>
          Object.hasOwn(shortcutDefinitions, id) &&
          (keys === null || (typeof keys === 'string' && keys.length <= 40 && validKeys(id as ShortcutId, keys))),
      ),
    ) as ShortcutOverrides
  } catch {
    return {}
  }
}

let overrides = read()
const listeners = new Set<() => void>()
function publish(next: ShortcutOverrides) {
  overrides = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === SHORTCUT_STORAGE_KEY || event.key === null) publish(read())
  })

function store(next: ShortcutOverrides) {
  try {
    localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* The current window keeps the choice when storage is denied. */
  }
  publish(next)
}

export function resolveShortcut(id: ShortcutId, from: ShortcutOverrides = overrides): string | null {
  const chosen = from[id]
  return chosen === undefined ? shortcutDefinitions[id].keys : chosen
}

export function matchesShortcut(event: KeyEventLike, id: ShortcutId): boolean {
  const keys = resolveShortcut(id)
  return keys !== null && matchesChord(event, keys)
}

export type ShortcutProblem =
  | { reason: 'needsModifier' }
  | { reason: 'singleKeyOnly' }
  | { reason: 'reserved' }
  | { reason: 'taken'; by: ShortcutId[] }

const overlaps = (a: ShortcutScope, b: ShortcutScope) => a === b || a === 'global' || b === 'global'

/** Why a chord cannot simply be assigned, or null when it is free. */
export function shortcutProblem(id: ShortcutId, keys: string): ShortcutProblem | null {
  const { kind, scope } = shortcutDefinitions[id]
  if (!validKeys(id, keys)) return { reason: kind === 'key' ? 'singleKeyOnly' : 'needsModifier' }
  if (reserved[scope].includes(keys) || ['Escape', 'Enter', 'Tab'].includes(keys)) return { reason: 'reserved' }
  const by = shortcutIds.filter(
    (other) => other !== id && overlaps(scope, shortcutDefinitions[other].scope) && resolveShortcut(other) === keys,
  )
  return by.length ? { reason: 'taken', by } : null
}

/** Assigns a chord (or none). Shortcuts that held it before are left without a key. */
export function setShortcut(id: ShortcutId, keys: string | null) {
  const next: ShortcutOverrides = { ...overrides }
  if (keys !== null) {
    const problem = shortcutProblem(id, keys)
    if (problem && problem.reason !== 'taken') return
    if (problem?.reason === 'taken') for (const other of problem.by) next[other] = null
  }
  if (keys === shortcutDefinitions[id].keys) delete next[id]
  else next[id] = keys
  store(next)
}

/** Back to the default; a shortcut that took the default key in the meantime gives it back. */
export function resetShortcut(id: ShortcutId) {
  setShortcut(id, shortcutDefinitions[id].keys)
}

export function resetAllShortcuts() {
  store({})
}

export function useShortcutOverrides(): ShortcutOverrides {
  return useSyncExternalStore(
    subscribe,
    () => overrides,
    () => overrides,
  )
}

export const isApplePlatform = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)

export type KeyNames = { ctrl: string; shift: string; alt: string; space: string; enter: string; escape: string }

const arrows: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }

/** "Strg Shift B" on Windows and Linux, "⇧⌘ B" on a Mac. */
export function formatShortcut(keys: string, names: KeyNames, apple = isApplePlatform()): string {
  const chord = parseChord(keys)
  const key =
    arrows[chord.key] ??
    ({ Space: names.space, Enter: names.enter, Escape: names.escape } as Record<string, string>)[chord.key] ??
    chord.key
  if (apple) {
    const symbols = `${chord.ctrl ? '⌃' : ''}${chord.alt ? '⌥' : ''}${chord.shift ? '⇧' : ''}${chord.mod ? '⌘' : ''}`
    return symbols ? `${symbols} ${key}` : key
  }
  return [chord.mod || chord.ctrl ? names.ctrl : '', chord.alt ? names.alt : '', chord.shift ? names.shift : '', key]
    .filter(Boolean)
    .join(' ')
}
