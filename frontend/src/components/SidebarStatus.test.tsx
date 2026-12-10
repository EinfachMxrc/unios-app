// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SidebarDayCard } from './SidebarStatus'

vi.mock('@/api', () => ({
  activeIntlLocale: () => 'de',
  useApi: (path: string) => ({
    data: path.startsWith('/api/tasks')
      ? {
          tasks: [1, 2, 3].map((n) => ({ id: String(n), title: String(n), parent_id: null, position: n, status: 'open', due_on: '2026-11-29' })),
        }
      : path === '/api/anki/study/status'
        ? { mode: 'integrated', due: 12 }
        : { deadlines: [] },
  }),
}))
vi.mock('@/hooks/useCampusDay', () => ({
  useCampusDay: () => ({ day: '2026-11-29', minutes: 600, now: new Date('2026-11-29T09:00:00Z') }),
}))
vi.mock('@/pages/today/useTodayAppointments', () => ({
  useTodayAppointments: () => ({ appointments: [], subscribed: true }),
}))
vi.mock('@/components/Mascot', () => ({ Mascot: () => null }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string, values?: { count?: number }) => (values?.count ? `${key}:${values.count}` : key)
  return { useT: () => ({ t }) }
})

const card = () =>
  render(
    <MemoryRouter>
      <SidebarDayCard enabled />
    </MemoryRouter>,
  )
const link = () => screen.getByRole('link')
const wait = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('changes its line and opens the list the line talks about', () => {
  card()
  expect(link().textContent).toContain('dayDueTasks:3')
  expect(link().getAttribute('href')).toBe('/deadlines#tasks')
  wait(6000)
  expect(link().textContent).toContain('dayCards:12')
  expect(link().getAttribute('href')).toBe('/study')
  wait(6000)
  expect(link().textContent).toContain('dayDueTasks:3')
})

it('stands still while the pointer rests on it', () => {
  const view = card()
  fireEvent.pointerEnter(view.container.querySelector('.sidebar-day-card')!)
  wait(30_000)
  expect(link().textContent).toContain('dayDueTasks:3')
})

it('lets a line be chosen by hand', () => {
  card()
  const dots = screen.getAllByRole('button')
  expect(dots).toHaveLength(2)
  fireEvent.click(dots[1])
  expect(link().textContent).toContain('dayCards:12')
  expect(dots[1].getAttribute('aria-pressed')).toBe('true')
})
