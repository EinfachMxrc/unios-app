// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { beginNewFreeNote } from '@/lib/sourceNoteSave'
import { matchesShortcut } from '@/lib/shortcuts'

export function useStudyKeyboard() {
  const navigate = useNavigate()
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const element = event.target instanceof Element ? event.target : null
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        element?.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"]')
      )
        return
      if (document.querySelector('[role="dialog"]')) return
      if (matchesShortcut(event, 'note.new')) {
        event.preventDefault()
        beginNewFreeNote()
        navigate('/notes?new=1')
      }
      if (matchesShortcut(event, 'palette.actions')) {
        event.preventDefault()
        window.dispatchEvent(new Event('unios:actions'))
      }
      const down = matchesShortcut(event, 'list.next')
      if (down || matchesShortcut(event, 'list.previous')) {
        const links = [
          ...document.querySelectorAll<HTMLElement>(
            'main [data-keyboard-list] a[href],main [data-keyboard-list] button:not(:disabled)',
          ),
        ].filter((item) => item.getClientRects().length > 0)
        if (!links.length) return
        const index = links.indexOf(document.activeElement as HTMLElement)
        const next =
          index < 0 ? (down ? 0 : links.length - 1) : Math.max(0, Math.min(links.length - 1, index + (down ? 1 : -1)))
        event.preventDefault()
        links[next].focus()
        links[next].scrollIntoView({ block: 'nearest' })
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [navigate])
}
