// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from 'react'
import { CALENDAR_VIEWS, type CalendarView } from '@/lib/calendarLayout'

type Actions = {
  onToday: () => void
  onStep: (direction: 1 | -1) => void
  onView: (view: CalendarView) => void
  onCreate: () => void
}

/** Typing and menus keep their keys. */
const TAKEN =
  'input:not([type="checkbox"]),textarea,select,[contenteditable="true"],[role="textbox"],[role="menu"],[role="tablist"]'
/** Every open dialog except the large calendar view, which is the calendar itself. */
const OTHER_DIALOG = '[role="dialog"]:not(.calendar-expanded),dialog[open]'

/** T today, left and right to step, 1 to 4 for the views, C to create. */
export function useCalendarShortcuts(enabled: boolean, actions: Actions) {
  const latest = useRef(actions)
  useEffect(() => {
    latest.current = actions
  })
  useEffect(() => {
    if (!enabled) return
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest(TAKEN) || document.querySelector(OTHER_DIALOG)) return
      const arrow = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : null
      if (arrow !== null) {
        // A grid that is wider than the window scrolls with these keys instead.
        if (target && target.scrollWidth > target.clientWidth + 1) return
        event.preventDefault()
        latest.current.onStep(arrow)
        return
      }
      const view = CALENDAR_VIEWS[Number(event.key) - 1]
      const key = event.key.toLowerCase()
      if (!view && key !== 't' && key !== 'c') return
      event.preventDefault()
      if (view) latest.current.onView(view)
      else if (key === 't') latest.current.onToday()
      else latest.current.onCreate()
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [enabled])
}
