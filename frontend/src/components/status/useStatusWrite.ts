// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import { ApiError, request } from '@/api'
import { useApiMutation } from '@/hooks/useApiMutation'
import { queryClient } from '@/offlineCache'

type Revisioned = { revision: number }

/**
 * Saves a status with the revision it was read at, offers exactly one step back
 * and drops that offer as soon as anything newer is confirmed.
 */
export function useStatusWrite<TData extends Revisioned, TStatus>({
  path,
  data,
  reload,
  payload,
  current,
  allowed,
  invalidate,
  messages,
}: {
  path: string
  data: TData | null
  reload: () => void
  payload: (base: TData, status: TStatus) => unknown
  current: (base: TData) => TStatus
  allowed: boolean
  invalidate: string[]
  messages: { saved: string; undone: string }
}) {
  const locked = useRef(false)
  const [undo, setUndo] = useState<{ status: TStatus; revision: number } | null>(null)
  const [message, setMessage] = useState('')
  const change = useApiMutation<TData, { base: TData; status: TStatus }>(
    ({ base, status }) => request<TData>(path, { method: 'PUT', body: JSON.stringify(payload(base, status)) }),
    { invalidate, onSuccess: (updated) => queryClient.setQueryData(['api', path], updated) },
  )
  useEffect(() => {
    setUndo(null)
    setMessage('')
  }, [path])
  useEffect(() => {
    if (undo && data && undo.revision !== data.revision) setUndo(null)
  }, [data, undo])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 2000)
    return () => window.clearTimeout(timer)
  }, [message])

  async function apply(status: TStatus, reversing = false) {
    if (!data || locked.current || !allowed) return
    if (reversing && (!undo || undo.revision !== data.revision)) {
      setUndo(null)
      return
    }
    locked.current = true
    setMessage('')
    setUndo(null)
    try {
      const updated = await change.mutateAsync({ base: data, status })
      if (!reversing) setUndo({ status: current(data), revision: updated.revision })
      setMessage(reversing ? messages.undone : messages.saved)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) reload()
      // useApiMutation retains the error next to the controls.
    } finally {
      locked.current = false
    }
  }

  return {
    pending: change.pending,
    error: change.error,
    message,
    select: (status: TStatus) => void apply(status),
    undo: undo ? () => void apply(undo.status, true) : undefined,
  }
}
