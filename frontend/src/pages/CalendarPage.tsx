// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CampusEvents } from '@/components/calendar/CampusEvents'
import { Shell } from '@/components/Shell'
import { TimetablePanel } from '@/components/TimetablePanel'
import { useT } from '@/i18n/useT'
import './CalendarPage.css'

/** The calendar as a page of its own: its toolbar is the only head line. */
export function CalendarPage() {
  const { t: nav } = useT('nav')
  const location = useLocation()
  const navigate = useNavigate()
  const [createRequest, setCreateRequest] = useState<string>()
  useEffect(() => {
    // "?new=event" opens the form once; the address then stays clean for reloads and tabs.
    if (new URLSearchParams(location.search).get('new') !== 'event') return
    setCreateRequest(location.key)
    navigate(location.pathname, { replace: true })
  }, [location.key, location.pathname, location.search, navigate])
  return (
    <Shell title={nav('calendar')} headingHidden>
      <TimetablePanel createRequest={createRequest} />
      <CampusEvents />
    </Shell>
  )
}
