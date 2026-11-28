// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { DeadlineItem } from '@/lib/deadlineList'
import { CalendarMonth } from './CalendarMonth'

vi.mock('@/i18n/useT', () => ({
  useT: () => ({ t: (key: string, values?: { count?: number }) => (values?.count ? `${key} ${values.count}` : key) }),
}))
vi.mock('@/api', () => ({
  localDate: (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('de-DE', { ...options, timeZone: 'Europe/Berlin' }).format(new Date(value)),
}))
afterEach(cleanup)

const event = (id: number, hour: string) => ({
  id,
  title: `Vorlesung ${id} · R1`,
  starts_at: `2026-11-25T${hour}:00:00Z`,
  ends_at: `2026-11-25T${hour}:45:00Z`,
})
const due: DeadlineItem = {
  key: 'deadline:1',
  title: 'Blatt 1',
  due_at: '2026-11-25T22:00:00Z',
  course_id: 1,
  course_name: 'Mathematik',
  assignment_id: 1,
  deadline_id: 1,
  url: null,
  status: 'submitted',
  origin: 'own',
  needs_confirmation: false,
}
function show(compact = false) {
  const calls = {
    onDay: vi.fn(),
    onShowDay: vi.fn(),
    onCreate: vi.fn(),
    onEvent: vi.fn(),
    onDeadline: vi.fn(),
  }
  render(
    <CalendarMonth
      day="2026-11-25"
      today="2026-11-25"
      now={new Date('2026-11-25T07:00:00Z')}
      events={[event(1, '08'), event(2, '10'), event(3, '12')]}
      deadlines={new Map([['2026-11-25', [due]]])}
      compact={compact}
      {...calls}
    />,
  )
  return calls
}
const cell = (date: string) => document.querySelector<HTMLElement>(`[data-month-day="${date}"]`)!

it('shows six weeks, due dates first and a way to the entries that do not fit', () => {
  const calls = show()
  expect(document.querySelectorAll('[data-month-day]')).toHaveLength(42)
  expect(cell('2026-10-26')).toBeTruthy()
  expect(cell('2026-11-01').dataset.outside).toBeUndefined()
  expect(cell('2026-12-01').dataset.outside).toBe('true')
  const entries = [...cell('2026-11-25').querySelectorAll('button')].map((button) => button.textContent)
  expect(entries).toEqual(['25', 'Blatt 1', '09:00Vorlesung 1', 'moreShort 2'])
  fireEvent.click(screen.getByRole('button', { name: 'moreEntries 2' }))
  expect(calls.onShowDay).toHaveBeenCalledWith('2026-11-25')
  fireEvent.click(screen.getByRole('button', { name: /deadlineDone/ }))
  expect(calls.onDeadline).toHaveBeenCalledWith(due)
  fireEvent.click(screen.getByTestId('timetable-event-1'))
  expect(calls.onEvent.mock.calls[0][0].id).toBe(1)
})

it('chooses days by click and arrow keys and creates by double click', () => {
  const calls = show()
  fireEvent.click(cell('2026-11-27'))
  expect(calls.onDay).toHaveBeenLastCalledWith('2026-11-27')
  const today = screen.getByRole('button', { name: 'Mittwoch, 25. November 2026' })
  expect(today.tabIndex).toBe(0)
  fireEvent.keyDown(today, { key: 'ArrowDown' })
  expect(calls.onDay).toHaveBeenLastCalledWith('2026-12-02')
  fireEvent.doubleClick(cell('2026-11-26'))
  expect(calls.onCreate).toHaveBeenCalledWith('2026-11-26')
})

it('shows only marks on a narrow screen', () => {
  show(true)
  expect(screen.queryByTestId('timetable-event-1')).toBeNull()
  expect(cell('2026-11-25').querySelectorAll('.calendar-month-marks i')).toHaveLength(4)
})
