// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useLayoutEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { EntryContextMenu } from '@/components/entry/EntryContextMenu'
import { isDesktopApp } from '@/lib/desktop'
import { inAppTarget, withCitedQuote } from '@/lib/inAppLinks'
import { observeWorkspaceTab, tabTarget, workspaceTabsSnapshot } from '@/lib/workspaceTabs'
import { matchesShortcut } from '@/lib/shortcuts'
import { useWorkspaceTabNavigation } from '@/hooks/useWorkspaceTabNavigation'

export function WorkspaceTabsController() {
  const location = useLocation()
  const navigate = useNavigate()
  const navigation = useWorkspaceTabNavigation()
  useLayoutEffect(() => {
    observeWorkspaceTab(`${location.pathname}${location.search}${location.hash}`, location.key, location.state)
  }, [location])
  useEffect(() => {
    const clear = () => {
      navigate('/', { replace: true })
    }
    window.addEventListener('unios:workspace-cleared', clear)
    return () => window.removeEventListener('unios:workspace-cleared', clear)
  }, [navigate])
  useEffect(() => {
    function target(event: MouseEvent) {
      if (!(event.target instanceof Element)) return null
      const link = event.target.closest('a[href]')
      if (!(link instanceof HTMLAnchorElement)) return null
      const to = inAppTarget(
        link,
        { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false },
        { desktop: true, origin: window.location.origin },
      )
      return to && tabTarget(to) ? { link, to: withCitedQuote(to, link) } : null
    }
    const modified = (event: MouseEvent) => {
      if (
        !isDesktopApp() ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.button === 1 || (event.button === 0 && (event.metaKey || event.ctrlKey)))
      )
        return
      const result = target(event)
      if (!result) return
      event.preventDefault()
      event.stopImmediatePropagation()
      navigation.open(result.to)
    }
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isDesktopApp()) return
      const tabs = workspaceTabsSnapshot()
      if (matchesShortcut(event, 'tabs.reopen')) {
        event.preventDefault()
        navigation.reopen()
      } else if (matchesShortcut(event, 'tabs.new')) {
        event.preventDefault()
        navigation.open('/workspace/new')
      } else if (matchesShortcut(event, 'tabs.close')) {
        event.preventDefault()
        navigation.close(tabs.active)
      } else if (event.ctrlKey && !event.altKey && event.key === 'Tab' && tabs.items.length > 1) {
        event.preventDefault()
        const index = tabs.items.findIndex((tab) => tab.id === tabs.active)
        navigation.select(tabs.items[(index + (event.shiftKey ? -1 : 1) + tabs.items.length) % tabs.items.length].id)
      }
    }
    document.addEventListener('click', modified, true)
    document.addEventListener('auxclick', modified, true)
    window.addEventListener('keydown', shortcut)
    return () => {
      document.removeEventListener('click', modified, true)
      document.removeEventListener('auxclick', modified, true)
      window.removeEventListener('keydown', shortcut)
    }
  }, [navigation])
  return <EntryContextMenu />
}
