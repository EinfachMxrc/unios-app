// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activeIntlLocale, useApi } from '@/api'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import { isoWeek } from '@/lib/isoWeek'
import { groupTasks, TASKS_PATH, type TasksResponse } from '@/lib/tasks'
import { usePreferences, type Preferences } from '@/preferences'
import { useTodayAppointments } from '@/pages/today/useTodayAppointments'
import { Mascot } from '@/components/Mascot'
import { dayLines, deadlinesWithinWeek } from '@/lib/dayLines'
import { motionDuration } from '@/lib/motion'
import type { Overview } from '@/types'

const ROTATE_MS = 6000

/**
 * Today at a glance above the navigation: the date and one changing line about
 * what is waiting. The line opens the list it talks about, and stands still
 * while the pointer or the keyboard is on the card.
 */
export function SidebarDayCard({ enabled }: { enabled: boolean }) {
  const { t } = useT('sidebar')
  const { t: entry } = useT('entry')
  const { day, now } = useCampusDay()
  const { appointments, subscribed } = useTodayAppointments(day, enabled)
  const tasks = useApi<TasksResponse>(TASKS_PATH, { enabled })
  const overview = useApi<Overview>('/api/overview', { enabled })
  // Learning has its own switch; a hidden area must not be advertised here.
  const { modules } = usePreferences()
  const cards = useApi<{ mode: string; due: number }>('/api/anki/study/status', {
    enabled: enabled && modules.courses,
  })
  const open = groupTasks(tasks.data?.tasks ?? [], day)
  const lines = dayLines({
    dueTasks: open.overdue.length + open.today.length,
    deadlines: deadlinesWithinWeek(overview.data?.deadlines ?? [], now),
    sessions: appointments.length,
    dueCards: modules.courses && cards.data?.mode === 'integrated' ? cards.data.due : 0,
    subscribed,
  })
  const [step, setStep] = useState(0)
  const [held, setHeld] = useState(false)
  const index = lines.length ? step % lines.length : 0
  const line = lines[index]
  const rotating = enabled && !held && lines.length > 1
  useEffect(() => {
    if (!rotating || !motionDuration(ROTATE_MS)) return
    const timer = window.setTimeout(() => setStep(index + 1), ROTATE_MS)
    return () => window.clearTimeout(timer)
  }, [rotating, index])
  const date = new Intl.DateTimeFormat(activeIntlLocale(), {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(now)
  if (!enabled) return null
  return (
    <div
      className="sidebar-day-card"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false)
      }}
    >
      <Link to={line?.to ?? '/deadlines#timetable'} className="sidebar-day">
        <Mascot size={30} mood="awake" />
        <span>
          <small>{t('dayLine', { date, week: isoWeek(day) })}</small>
          {line && (
            <strong key={line.key} data-now={line.now || undefined}>
              {entry(line.key, { count: line.count })}
            </strong>
          )}
        </span>
      </Link>
      {lines.length > 1 && (
        <div className="sidebar-day-dots">
          {lines.map((item, position) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={position === index}
              aria-label={entry('dayChoose', { index: position + 1, total: lines.length })}
              onClick={() => setStep(position)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Small counters next to the navigation entries that have something waiting today. */
export function useSidebarBadges(modules: Preferences['modules']): Record<string, string> {
  const { day } = useCampusDay()
  const tasks = useApi<TasksResponse>(TASKS_PATH, { enabled: modules.deadlines })
  const cards = useApi<{ mode: string; due: number }>('/api/anki/study/status', { enabled: modules.courses })
  const groups = groupTasks(tasks.data?.tasks ?? [], day)
  const dueTasks = groups.overdue.length + groups.today.length
  const dueCards = cards.data?.mode === 'integrated' ? cards.data.due : 0
  return {
    ...(dueTasks ? { deadlines: String(dueTasks) } : {}),
    ...(dueCards ? { learning: dueCards > 999 ? '999+' : String(dueCards) } : {}),
  }
}
