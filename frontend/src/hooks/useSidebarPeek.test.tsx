// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PEEK_EXIT_DURATION, PEEK_LEAVE_DELAY, useSidebarPeek } from './useSidebarPeek'

function Frame({ hidden = true, dialogOpen = false }: { hidden?: boolean; dialogOpen?: boolean }) {
  const peek = useSidebarPeek(hidden)
  return (
    <>
      <div data-testid="edge" onPointerEnter={peek.open} />
      <aside data-testid="panel" data-phase={peek.phase} {...peek.panelProps}>
        <button type="button" aria-haspopup="dialog" aria-expanded={dialogOpen}>
          anpassen
        </button>
      </aside>
    </>
  )
}

const frame = (props: { hidden?: boolean; dialogOpen?: boolean } = {}) =>
  render(
    <MemoryRouter>
      <Frame {...props} />
    </MemoryRouter>,
  )
const phase = () => screen.getByTestId('panel').dataset.phase
const wait = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('opens at the edge and glides away after the pointer left', () => {
  frame()
  fireEvent.pointerEnter(screen.getByTestId('edge'))
  expect(phase()).toBe('open')
  fireEvent.pointerLeave(screen.getByTestId('panel'))
  wait(PEEK_LEAVE_DELAY - 1)
  expect(phase()).toBe('open')
  wait(1)
  expect(phase()).toBe('leaving')
  wait(PEEK_EXIT_DURATION)
  expect(phase()).toBe('closed')
})

it('stays when the pointer comes back in time', () => {
  frame()
  fireEvent.pointerEnter(screen.getByTestId('edge'))
  fireEvent.pointerLeave(screen.getByTestId('panel'))
  fireEvent.pointerEnter(screen.getByTestId('panel'))
  wait(PEEK_LEAVE_DELAY * 4)
  expect(phase()).toBe('open')
})

it('stays while one of its dialogs is open and closes with Escape', () => {
  frame({ dialogOpen: true })
  fireEvent.pointerEnter(screen.getByTestId('edge'))
  fireEvent.pointerLeave(screen.getByTestId('panel'))
  wait(PEEK_LEAVE_DELAY * 4)
  expect(phase()).toBe('open')
  fireEvent.keyDown(window, { key: 'Escape' })
  wait(PEEK_EXIT_DURATION)
  expect(phase()).toBe('closed')
})

it('does nothing while the sidebar is pinned', () => {
  frame({ hidden: false })
  fireEvent.pointerEnter(screen.getByTestId('edge'))
  expect(phase()).toBe('closed')
})
