// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'

/**
 * Which row of a result list the keyboard points at. The first row is chosen
 * whenever the list changes, so Enter always opens the best match.
 */
export function useListHighlight(ids: string[]) {
  const signature = ids.join('|')
  const [chosen, setChosen] = useState({ signature, index: 0 })
  const index = chosen.signature === signature ? Math.min(chosen.index, Math.max(0, ids.length - 1)) : 0
  const active = ids[index]
  useEffect(() => {
    if (!active) return
    // jsdom has no layout and therefore no scrollIntoView.
    document.getElementById(active)?.scrollIntoView?.({ block: 'nearest' })
  }, [active])
  return {
    active,
    move(step: number) {
      if (ids.length) setChosen({ signature, index: (index + step + ids.length) % ids.length })
    },
    point(id: string) {
      const next = ids.indexOf(id)
      if (next >= 0 && next !== index) setChosen({ signature, index: next })
    },
  }
}
