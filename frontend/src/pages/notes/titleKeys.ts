// SPDX-License-Identifier: AGPL-3.0-or-later

import type { KeyboardEvent } from 'react'

/** Enter in a note title continues in the text of the same page. */
export function enterText(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
  event.preventDefault()
  event.currentTarget.closest('.note-canvas')?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus()
}
