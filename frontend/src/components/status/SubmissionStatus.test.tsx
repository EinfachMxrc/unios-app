// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { markHostReachable, markHostVerified } from '@/hostAvailability'
import type { Progress } from '@/lib/progress'
import { setRuntimeVerified } from '@/lib/runtimeAccess'
import { queryClient } from '@/offlineCache'
import { SubmissionStatus } from './SubmissionStatus'
import '@/i18n'

vi.mock('@/hooks/host', () => ({ useWritableHost: () => true }))
const path = '/api/assignments/7/progress'
let progress: Progress
let writes: Record<string, unknown>[]
beforeEach(() => {
  queryClient.clear()
  markHostReachable(true)
  markHostVerified(1)
  setRuntimeVerified(true)
  progress = {
    assignment_id: 7,
    status: 'submitted',
    origin: 'moodle',
    revision: 0,
    updated_at: null,
    moodle_status: 'submitted',
    moodle_checked_at: '2026-11-25T09:00:00Z',
  }
  writes = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === path && options?.method === 'PUT') {
        const payload = JSON.parse(options.body as string) as { status: Progress['status']; expected_revision: number }
        writes.push(payload)
        if (payload.expected_revision !== progress.revision)
          return Response.json({ detail: 'Der Abgabestatus wurde inzwischen geändert.' }, { status: 409 })
        progress = { ...progress, status: payload.status, origin: 'own', revision: progress.revision + 1 }
      }
      return Response.json(progress)
    }),
  )
})
afterEach(() => {
  cleanup()
  queryClient.clear()
  setRuntimeVerified(false)
  vi.unstubAllGlobals()
})
const show = (removed = false) =>
  render(
    <QueryClientProvider client={queryClient}>
      <SubmissionStatus assignmentId={7} removed={removed} />
    </QueryClientProvider>,
  )
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

it('says that Moodle preset the status, saves a choice and takes it back', async () => {
  show()
  await waitFor(() => expect(pressed('Abgegeben')).toBe('true'))
  expect(screen.getByText(/Von Moodle bestätigt/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'In Arbeit' }))
  await waitFor(() => expect(pressed('In Arbeit')).toBe('true'))
  expect(screen.queryByText(/Von Moodle bestätigt/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }))
  await waitFor(() => expect(pressed('Abgegeben')).toBe('true'))
  expect(writes).toEqual([
    { status: 'in_progress', expected_revision: 0 },
    { status: 'submitted', expected_revision: 1 },
  ])
})

it('shows the conflict and loads the newer status', async () => {
  show()
  await waitFor(() => expect(pressed('Abgegeben')).toBe('true'))
  progress = { ...progress, status: 'graded', origin: 'own', revision: 3 }
  fireEvent.click(screen.getByRole('button', { name: 'In Arbeit' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('inzwischen geändert'))
  await waitFor(() => expect(pressed('Bewertet')).toBe('true'))
})

it('does not write for an assignment that was removed at the source', async () => {
  show(true)
  await waitFor(() => expect(pressed('Abgegeben')).toBe('true'))
  expect(screen.getByRole('button', { name: 'In Arbeit' }).hasAttribute('disabled')).toBe(true)
})
