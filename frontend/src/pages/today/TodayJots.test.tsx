// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { TodayJots } from './TodayJots'

const mocks = vi.hoisted(() => ({ useApi: vi.fn() }))
vi.mock('@/api', () => ({ useApi: mocks.useApi, localDate: (value: string) => value }))

const entry = (id: string, body: string, incorporated_at: string | null, note_id: string | null) => ({
  id,
  body,
  incorporated_at,
  note_id,
  created_at: '2026-10-01',
})
afterEach(cleanup)

it('lists the entries still waiting to be worked in and links each to its row', () => {
  mocks.useApi.mockReturnValue({
    data: {
      jots: [
        entry('a', 'Noch offen mit eigener Notiz', null, 'note-1'),
        entry('b', 'Schon eingearbeitet', '2026-10-02', null),
      ],
    },
  })
  render(
    <MemoryRouter>
      <TodayJots />
    </MemoryRouter>,
  )
  expect(mocks.useApi).toHaveBeenCalledWith('/api/jots?preset=open&limit=4')
  expect(screen.getByText('Noch offen mit eigener Notiz')).toBeTruthy()
  expect(screen.queryByText('Schon eingearbeitet')).toBeNull()
  const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
  expect(links).toContain('/jots#jot-a')
  expect(links).not.toContain('/jots#jot-b')
})
