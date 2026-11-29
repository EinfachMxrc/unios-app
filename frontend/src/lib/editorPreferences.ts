// SPDX-License-Identifier: AGPL-3.0-or-later
/** Writing comfort for notes on this device. Applied as document attributes the editor styles read. */
import { useSyncExternalStore } from 'react'

export const EDITOR_PREFERENCES_KEY = 'unios-editor-preferences-v1'
export const noteTextSizes = ['small', 'normal', 'large', 'xlarge'] as const
export type NoteTextSize = (typeof noteTextSizes)[number]
export type EditorPreferences = { textSize: NoteTextSize; spellcheck: boolean }
const defaults: EditorPreferences = { textSize: 'normal', spellcheck: true }

function read(): EditorPreferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem(EDITOR_PREFERENCES_KEY) ?? 'null',
    ) as Partial<EditorPreferences> | null
    return {
      textSize: noteTextSizes.includes(saved?.textSize as NoteTextSize) ? saved!.textSize! : defaults.textSize,
      spellcheck: saved?.spellcheck !== false,
    }
  } catch {
    return defaults
  }
}

let current = read()
const listeners = new Set<() => void>()
function apply() {
  document.documentElement.dataset.noteTextSize = current.textSize
}
function publish(next: EditorPreferences) {
  current = next
  apply()
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
if (typeof window !== 'undefined') {
  apply()
  window.addEventListener('storage', (event) => {
    if (event.key === EDITOR_PREFERENCES_KEY || event.key === null) publish(read())
  })
}

export function editorPreferences(): EditorPreferences {
  return current
}

export function setEditorPreferences(change: Partial<EditorPreferences>) {
  const next = { ...current, ...change }
  try {
    localStorage.setItem(EDITOR_PREFERENCES_KEY, JSON.stringify(next))
  } catch {
    /* The current window keeps the choice when storage is denied. */
  }
  publish(next)
}

export function useEditorPreferences() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => defaults,
  )
}
