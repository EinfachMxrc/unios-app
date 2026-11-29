// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, type ReactNode } from 'react'
import { request, useApi } from '@/api'
import { ActionFeedback } from '@/components/ActionFeedback'
import { useWritableHost } from '@/hooks/host'
import { useApiMutation } from '@/hooks/useApiMutation'
import { queryClient } from '@/offlineCache'
import { SettingRow, Switch } from './SettingsParts'
import type { SettingId } from './catalog'

/** A yes/no preference the host stores: saved at once, with a visible confirmation. */
export function ServerToggleRow({
  id,
  path,
  method,
  messages,
  invalidate,
  extra,
}: {
  id: SettingId
  path: string
  method: 'PUT' | 'PATCH'
  messages: { saving: string; on: string; off: string }
  invalidate?: string[]
  /** A related action shown before the switch. */
  extra?: ReactNode
}) {
  const canWrite = useWritableHost()
  const { data, error, reload } = useApi<{ enabled: boolean }>(path)
  const [saved, setSaved] = useState('')
  const change = useApiMutation(
    (enabled: boolean) => request<{ enabled: boolean }>(path, { method, body: JSON.stringify({ enabled }) }),
    {
      invalidate,
      onSuccess: (result) => {
        queryClient.setQueryData(['api', path], result)
        reload()
        setSaved(result.enabled ? messages.on : messages.off)
      },
    },
  )
  const status = change.pending ? (
    <ActionFeedback tone="pending" message={messages.saving} />
  ) : change.error ? (
    <ActionFeedback tone="error" message={change.error} />
  ) : saved ? (
    <ActionFeedback tone="success" message={saved} />
  ) : error && !data ? (
    <ActionFeedback tone="error" message={error} />
  ) : null
  return (
    <SettingRow id={id} status={status}>
      {(control) => (
        <>
          {extra}
          <Switch
            {...control}
            checked={data?.enabled ?? false}
            disabled={!data || !canWrite || change.pending}
            busy={change.pending}
            onChange={(enabled) => {
              setSaved('')
              change.mutate(enabled)
            }}
          />
        </>
      )}
    </SettingRow>
  )
}
