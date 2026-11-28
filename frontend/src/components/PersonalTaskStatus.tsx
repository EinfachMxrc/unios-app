// SPDX-License-Identifier: AGPL-3.0-or-later
import { Check, Circle, Minus } from 'lucide-react'
import { useApi } from '@/api'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { taskWorkflowPayload, type TaskMetadata, type TaskWorkflowStatus } from '@/lib/taskWorkflow'
import { StatusControl } from './status/StatusControl'
import { useStatusWrite } from './status/useStatusWrite'

const ICONS = { open: Circle, working: Minus, done: Check } as const

/** The three-step state of a deadline that belongs to no assignment. */
export function PersonalTaskStatus({ id, removed = false }: { id: number; removed?: boolean }) {
  const { t } = useT('ownTaskSupport')
  const path = `/api/metadata/deadline/${id}`
  const { data, error, reload } = useApi<TaskMetadata>(path)
  const canWrite = useWritableHost()
  const write = useStatusWrite<TaskMetadata, TaskWorkflowStatus>({
    path,
    data,
    reload,
    payload: taskWorkflowPayload,
    current: (base) => base.workflow_status,
    allowed: canWrite && !removed,
    invalidate: ['/api/overview', '/api/deadlines', '/api/deadlines/overview', `/api/peek/deadlines/${id}`],
    messages: { saved: t('saved'), undone: t('undone') },
  })
  return (
    <StatusControl<'open' | 'working' | 'done'>
      title={t('title')}
      options={(['open', 'working', 'done'] as const).map((value) => ({ value, label: t(value), icon: ICONS[value] }))}
      value={data?.workflow_status}
      ready={!!data}
      disabled={!canWrite || removed}
      pending={write.pending}
      loadError={error}
      error={write.error}
      message={write.message}
      labels={{ loading: t('loading'), saving: t('saving'), retry: t('retry'), undo: t('undo') }}
      onSelect={write.select}
      onRetry={reload}
      onUndo={write.undo}
    />
  )
}
