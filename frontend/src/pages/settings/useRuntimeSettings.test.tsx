// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRuntimeSettingsStore, type RuntimeValues } from './useRuntimeSettings'

const values: RuntimeValues = {
  sync_interval_minutes: 60,
  quiet_hours_start: null,
  quiet_hours_end: null,
  snapshot_interval_minutes: 10,
  deadline_warning_days: [7, 3, 1],
  automatic_takeover_enabled: false,
}
const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  store: vi.fn(),
  data: null as unknown,
}))
vi.mock('@/api', () => ({
  request: mocks.request,
  useApi: () => ({ data: mocks.data, error: null }),
}))
vi.mock('@/offlineCache', () => ({ queryClient: { setQueryData: mocks.store } }))
vi.mock('@/hooks/useApiMutation', () => ({ extractApiErrorMessage: (cause: Error) => cause.message }))
const messages = { pending: 'saving', success: 'saved' }
const sent = (call: number) => JSON.parse(mocks.request.mock.calls[call][1].body)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.data = { values, revision: 4 }
})
afterEach(cleanup)

it('queues quick edits so each builds on the revision before it', async () => {
  mocks.request.mockImplementation(async (_path: string, init: { body: string }) => {
    const body = JSON.parse(init.body)
    return { values: body.values, revision: body.expected_revision + 1 }
  })
  const { result } = renderHook(() => useRuntimeSettingsStore())
  act(() => {
    result.current.save('sync_interval_minutes', { sync_interval_minutes: 30 }, messages)
    result.current.save('automatic_takeover_enabled', { automatic_takeover_enabled: true }, messages)
  })
  await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2))
  expect(sent(0).expected_revision).toBe(4)
  expect(sent(1)).toEqual({
    expected_revision: 5,
    values: { ...values, sync_interval_minutes: 30, automatic_takeover_enabled: true },
  })
  await waitFor(() =>
    expect(result.current.saveState).toEqual({
      field: 'automatic_takeover_enabled',
      tone: 'success',
      message: 'saved',
    }),
  )
})

it('reports a conflict, fetches the current state and still saves the queued edit', async () => {
  mocks.request
    .mockRejectedValueOnce(new Error('changed meanwhile'))
    .mockResolvedValueOnce({ values, revision: 8 })
    .mockResolvedValue({ values, revision: 9 })
  const { result } = renderHook(() => useRuntimeSettingsStore())
  act(() => {
    result.current.save('sync_interval_minutes', { sync_interval_minutes: 30 }, messages)
    result.current.save('snapshot_interval_minutes', { snapshot_interval_minutes: 20 }, messages)
  })
  await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(3))
  expect(mocks.request.mock.calls[1]).toEqual(['/api/runtime-settings'])
  expect(sent(2)).toEqual({ expected_revision: 8, values: { ...values, snapshot_interval_minutes: 20 } })
  await waitFor(() => expect(result.current.saveState?.tone).toBe('success'))
})

it('keeps the error visible when the host cannot be read either', async () => {
  mocks.request.mockRejectedValue(new Error('offline'))
  const { result } = renderHook(() => useRuntimeSettingsStore())
  act(() => result.current.save('sync_interval_minutes', { sync_interval_minutes: 30 }, messages))
  await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2))
  expect(result.current.saveState).toEqual({ field: 'sync_interval_minutes', tone: 'error', message: 'offline' })
})
