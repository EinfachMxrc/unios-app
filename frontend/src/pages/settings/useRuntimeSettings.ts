// SPDX-License-Identifier: AGPL-3.0-or-later
import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { request, useApi } from '@/api'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { queryClient } from '@/offlineCache'

const PATH = '/api/runtime-settings'
export type RuntimeValues = {
  sync_interval_minutes: number
  quiet_hours_start: number | null
  quiet_hours_end: number | null
  snapshot_interval_minutes: number
  deadline_warning_days: number[]
  automatic_takeover_enabled: boolean
}
type State = { values: RuntimeValues; revision: number }
export type RuntimeField = keyof RuntimeValues
export type SaveState = { field: RuntimeField; tone: 'pending' | 'success' | 'error'; message: string }

/**
 * The host's live preferences, saved one row at a time. Writes queue up and each
 * one builds on the revision the previous one returned, so quick edits in two
 * rows never overwrite each other.
 */
export function useRuntimeSettingsStore() {
  const { data, error } = useApi<State>(PATH)
  const [saveState, setSaveState] = useState<SaveState | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const latest = useRef<State | null>(null)
  if (data && (!latest.current || data.revision >= latest.current.revision)) latest.current = data

  const adopt = useCallback((state: State) => {
    latest.current = state
    queryClient.setQueryData(['api', PATH], state)
  }, [])

  const save = useCallback(
    (field: RuntimeField, change: Partial<RuntimeValues>, messages: { pending: string; success: string }) => {
      setSaveState({ field, tone: 'pending', message: messages.pending })
      queue.current = queue.current.then(async () => {
        const base = latest.current
        if (!base) return
        try {
          const saved = await request<State>(PATH, {
            method: 'PUT',
            body: JSON.stringify({ expected_revision: base.revision, values: { ...base.values, ...change } }),
          })
          adopt(saved)
          setSaveState({ field, tone: 'success', message: messages.success })
        } catch (cause) {
          setSaveState({ field, tone: 'error', message: extractApiErrorMessage(cause) })
          // Another window may have saved meanwhile. Fetch what the host holds now,
          // so that queued and later edits build on it instead of failing again.
          await request<State>(PATH).then(adopt, () => undefined)
        }
      })
    },
    [adopt],
  )
  const reset = useCallback(() => setSaveState(null), [])
  return { values: data?.values ?? null, error, save, saveState, reset }
}

export type RuntimeStore = ReturnType<typeof useRuntimeSettingsStore>
export const RuntimeSettingsContext = createContext<RuntimeStore | null>(null)
export function useRuntimeSettings(): RuntimeStore {
  const store = useContext(RuntimeSettingsContext)
  if (!store) throw new Error('RuntimeSettingsContext is missing')
  return store
}
