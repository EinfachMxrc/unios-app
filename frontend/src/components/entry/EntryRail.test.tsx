// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EntryRail } from './EntryRail'
import { RAIL_STORAGE_KEY, resetRailState } from './useRailState'

vi.mock('@/api', () => ({
  useApi: (path: string) => ({
    data: path.endsWith('/context')
      ? [{ relation: 'course', target: { type: 'course', id: '2', title: 'Analysis', url: '/courses/2' } }]
      : undefined,
    error: null,
  }),
}))
vi.mock('@/components/LinkedItems', () => ({ LinkedItems: () => <p>explicit links</p> }))
vi.mock('@/components/MetadataEditor', () => ({ MetadataEditor: () => null }))
vi.mock('@/components/EntityActivity', () => ({ EntityActivity: () => null }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string) => key
  return { useT: () => ({ t }) }
})

const rail = () =>
  render(
    <MemoryRouter>
      <EntryRail kind="note" id="n1" rows={[{ label: 'Kurs', value: '' }]} />
    </MemoryRouter>,
  )

beforeEach(() => {
  localStorage.clear()
  resetRailState()
})
afterEach(cleanup)

it('shows properties and relations, with a word for missing values', () => {
  rail()
  expect(screen.getByText('unknown')).toBeTruthy()
  expect(screen.getByRole('link', { name: /Analysis/ }).getAttribute('href')).toBe('/courses/2')
  expect(screen.getByText('explicit links')).toBeTruthy()
})

it('collapses to one button and remembers that', () => {
  rail()
  fireEvent.click(screen.getByRole('button', { name: 'hideDetails' }))
  expect(screen.queryByText('explicit links')).toBeNull()
  cleanup()
  resetRailState()
  rail()
  fireEvent.click(screen.getByRole('button', { name: 'showDetails' }))
  expect(screen.getByText('explicit links')).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(RAIL_STORAGE_KEY)!).open).toBe(true)
})

it('keeps a closed section closed', () => {
  localStorage.setItem(RAIL_STORAGE_KEY, JSON.stringify({ open: true, closed: ['links', 'nonsense'] }))
  rail()
  expect(screen.queryByText('explicit links')).toBeNull()
  expect(screen.getByText('Kurs')).toBeTruthy()
})

it('has no collapse button inside a panel that closes on its own', () => {
  localStorage.setItem(RAIL_STORAGE_KEY, JSON.stringify({ open: false, closed: [] }))
  render(
    <MemoryRouter>
      <EntryRail fixed kind="resource" id="4" />
    </MemoryRouter>,
  )
  expect(screen.queryByRole('button', { name: 'hideDetails' })).toBeNull()
  expect(screen.getByText('explicit links')).toBeTruthy()
})
