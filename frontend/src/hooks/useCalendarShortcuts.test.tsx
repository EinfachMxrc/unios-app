// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useCalendarShortcuts } from './useCalendarShortcuts'

afterEach(cleanup)

const actions = () => ({ onToday: vi.fn(), onStep: vi.fn(), onView: vi.fn(), onCreate: vi.fn() })

function Page({
  calls,
  enabled = true,
  dialog = '',
}: {
  calls: ReturnType<typeof actions>
  enabled?: boolean
  dialog?: string
}) {
  useCalendarShortcuts(enabled, calls)
  return (
    <div>
      <input aria-label="field" />
      <input type="checkbox" aria-label="filter" />
      <button type="button" onKeyDown={(event) => event.preventDefault()}>
        grid
      </button>
      {dialog && <div role="dialog" className={dialog} />}
    </div>
  )
}

it('steps, switches views, jumps to today and starts a new appointment', () => {
  const calls = actions()
  render(<Page calls={calls} />)
  for (const key of ['t', 'ArrowLeft', 'ArrowRight', '1', '2', '3', '4', 'C']) fireEvent.keyDown(document.body, { key })
  expect(calls.onToday).toHaveBeenCalledOnce()
  expect(calls.onStep.mock.calls).toEqual([[-1], [1]])
  expect(calls.onView.mock.calls).toEqual([['day'], ['workweek'], ['week'], ['month']])
  expect(calls.onCreate).toHaveBeenCalledOnce()
})

it('leaves typing, handled keys, combinations and other keys alone', () => {
  const calls = actions()
  render(<Page calls={calls} />)
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 't' })
  fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' })
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'])
    fireEvent.keyDown(document.body, { key: 'c', [modifier]: true })
  for (const key of ['5', '0', 'x', 'ArrowUp']) fireEvent.keyDown(document.body, { key })
  expect(Object.values(calls).flatMap((call) => call.mock.calls)).toEqual([])
  fireEvent.keyDown(screen.getByRole('checkbox'), { key: '4' })
  expect(calls.onView).toHaveBeenCalledWith('month')
})

it('pauses for dialogs but keeps working inside the large calendar view', () => {
  const calls = actions()
  const view = render(<Page calls={calls} dialog="calendar-event-dialog" />)
  fireEvent.keyDown(document.body, { key: 't' })
  view.rerender(<Page calls={calls} enabled={false} />)
  fireEvent.keyDown(document.body, { key: 't' })
  expect(calls.onToday).not.toHaveBeenCalled()
  view.rerender(<Page calls={calls} dialog="calendar-expanded" />)
  fireEvent.keyDown(document.querySelector('.calendar-expanded')!, { key: 't' })
  expect(calls.onToday).toHaveBeenCalledOnce()
})
