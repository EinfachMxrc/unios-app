// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SEEN_RELEASE_KEY } from '@/lib/releaseNotes'
import { WhatsNew } from './WhatsNew'

vi.mock('@/components/Mascot', () => ({ Mascot: () => null }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}:${Object.values(values).join()}` : key)
  return { useT: () => ({ t }) }
})

const dialog = (news: { since: string | null } | null, at = '/') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <WhatsNew news={news} latest="9.9.9" />
    </MemoryRouter>,
  )

beforeEach(() => localStorage.clear())
afterEach(cleanup)

it('shows the releases since the last seen one and remembers the dismissal', async () => {
  dialog({ since: '0.1.30' })
  expect(await screen.findByRole('dialog', { name: 'newsTitle' })).toBeTruthy()
  expect(screen.getByText('newsVersion:0.1.31')).toBeTruthy()
  expect(screen.queryByText('newsVersion:0.1.30')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'newsClose' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem(SEEN_RELEASE_KEY)).toBe('9.9.9')
})

it('shows three releases at most and counts the older ones', async () => {
  dialog({ since: '0.1.0' })
  await screen.findByRole('dialog')
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)
  expect(screen.getByText(/^newsOlder:/)).toBeTruthy()
})

it('stays away without news and during setup', async () => {
  dialog(null)
  dialog({ since: '0.1.0' }, '/setup')
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
})
