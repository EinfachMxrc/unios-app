// SPDX-License-Identifier: AGPL-3.0-or-later

import { useNavigate } from 'react-router-dom'
import { useWorkspaceTabNavigation } from '@/hooks/useWorkspaceTabNavigation'
import { isDesktopApp, openExternalUrl } from '@/lib/desktop'
import { beginNewFreeNote } from '@/lib/sourceNoteSave'

export const isWebAddress = (to: string) => /^https:\/\//.test(to)

/**
 * Opens a result: here, in a new UniOS tab, or outside for a foreign web page.
 * Returns false when no further tab fits.
 */
export function useOpenTarget() {
  const navigate = useNavigate()
  const tabs = useWorkspaceTabNavigation()
  return (to: string, newTab: boolean, before?: () => void): boolean => {
    if (isWebAddress(to)) {
      before?.()
      const inBrowser = () => window.open(to, '_blank', 'noopener,noreferrer')
      if (isDesktopApp()) void openExternalUrl(to).catch(inBrowser)
      else inBrowser()
      return true
    }
    if (to === '/notes?new=1') beginNewFreeNote()
    if (newTab) {
      if (!tabs.open(to)) return false
      before?.()
      return true
    }
    before?.()
    navigate(to)
    return true
  }
}
