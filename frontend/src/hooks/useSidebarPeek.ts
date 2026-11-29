// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * The hidden sidebar glides in while the pointer rests on the left edge and
 * leaves again once the pointer does. It never changes the saved choice.
 */
import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { motionDuration } from '@/lib/motion'

export type PeekPhase = 'closed' | 'open' | 'leaving'

/** A short grace period, so a pointer that slips over the border keeps the panel. */
export const PEEK_LEAVE_DELAY = 260
export const PEEK_EXIT_DURATION = 140

/** Open dialogs and keyboard focus keep the panel; a mouse click inside does not. */
function inUse(panel: HTMLElement): boolean {
  if (panel.querySelector('[aria-haspopup="dialog"][aria-expanded="true"]')) return true
  try {
    return !!panel.querySelector(':focus-visible')
  } catch {
    return false
  }
}

export function useSidebarPeek(enabled: boolean) {
  const [phase, setPhase] = useState<PeekPhase>('closed')
  const panel = useRef<HTMLElement | null>(null)
  const timer = useRef<number | null>(null)
  const location = useLocation()

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }, [])

  const close = useCallback(() => {
    cancel()
    setPhase((current) => (current === 'closed' ? current : 'leaving'))
    timer.current = window.setTimeout(() => setPhase('closed'), motionDuration(PEEK_EXIT_DURATION))
  }, [cancel])

  const open = useCallback(() => {
    cancel()
    setPhase('open')
  }, [cancel])

  useEffect(() => cancel, [cancel])

  // Choosing a destination or pinning the sidebar ends the peek.
  useEffect(() => {
    cancel()
    setPhase('closed')
  }, [enabled, location.key, cancel])

  useEffect(() => {
    if (phase !== 'open') return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [phase, close])

  const leaveLater = (element: HTMLElement) => {
    cancel()
    panel.current = element
    timer.current = window.setTimeout(() => {
      if (panel.current && inUse(panel.current)) return
      close()
    }, PEEK_LEAVE_DELAY)
  }

  return {
    phase: enabled ? phase : ('closed' as PeekPhase),
    open,
    /** Spread onto the sidebar element while it can be peeked. */
    panelProps: enabled
      ? {
          onPointerEnter: open,
          onPointerLeave: (event: PointerEvent<HTMLElement>) => leaveLater(event.currentTarget),
          onBlur: (event: FocusEvent<HTMLElement>) => {
            if (!event.currentTarget.contains(event.relatedTarget)) leaveLater(event.currentTarget)
          },
        }
      : {},
  }
}
