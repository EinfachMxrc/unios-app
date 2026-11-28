// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import {
  AlarmClock,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  Sun,
} from 'lucide-react'
import { useApi } from '@/api'
import { AssignmentDeadline } from '@/components/AssignmentDeadline'
import { Empty, Failure, Loading } from '@/components/State'
import { useCampusDay } from '@/hooks/useCampusDay'
import { useT } from '@/i18n/useT'
import {
  DEADLINE_OVERVIEW_PATH,
  peekTarget,
  type DeadlineGroupId,
  type DeadlineItem,
  type DeadlineOverview,
} from '@/lib/deadlineList'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { Assignment } from '@/types'
import type { PeekTarget } from '@/components/TaskPeekDrawer'
import { DeadlineRow } from './DeadlineRow'
import './Deadlines.css'

const ICONS = {
  overdue: AlarmClock,
  today: Sun,
  this_week: CalendarDays,
  next_week: CalendarRange,
  later: CalendarClock,
  no_date: CircleDashed,
  done: CircleCheck,
} as const
// A long backlog stays scannable; the rest is one click away.
const FIRST_ROWS = 20

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

export function DeadlineList({
  onPeek,
  unresolved,
  onConfirmed,
}: {
  onPeek: (target: PeekTarget) => void
  /** Assignments whose date is only named in their text and still has to be confirmed. */
  unresolved: Assignment[]
  onConfirmed: () => void
}) {
  const { t } = useT('deadlineList')
  const { data, error, refreshError, loading, reload } = useApi<DeadlineOverview>(DEADLINE_OVERVIEW_PATH, {
    refetchInterval: 60_000,
  })
  const { now } = useCampusDay()
  const [collapsed, setCollapsed] = useWorkspaceState<string[]>('deadlines:collapsed', ['done'], { valid: isIdList })
  const [expanded, setExpanded] = useState<DeadlineGroupId[]>([])
  const failure = error ?? refreshError
  const groups = data?.groups.filter((group) => group.items.length) ?? []
  const open = groups.some((group) => group.id !== 'done')

  function row(item: DeadlineItem) {
    const confirm = item.needs_confirmation ? unresolved.find((entry) => entry.id === item.assignment_id) : undefined
    return (
      <DeadlineRow key={item.key} item={item} now={now} onOpen={() => onPeek(peekTarget(item))}>
        {confirm && (
          <AssignmentDeadline
            item={confirm}
            onSaved={() => {
              reload()
              onConfirmed()
            }}
          />
        )}
      </DeadlineRow>
    )
  }

  return (
    <section className="deadline-list" aria-label={t('listLabel')} data-keyboard-list>
      {loading && !data && <Loading variant="rows" />}
      {failure && <Failure message={failure} retry={reload} />}
      {data && !groups.length && <Empty icon={CalendarCheck2} title={t('emptyTitle')} text={t('emptyText')} />}
      {data && groups.length > 0 && !open && (
        <Empty icon={CalendarCheck2} title={t('clearTitle')} text={t('clearText')} />
      )}
      {groups.map((group) => {
        const Icon = ICONS[group.id]
        const isOpen = !collapsed.includes(group.id)
        const all = expanded.includes(group.id)
        const shown = all ? group.items : group.items.slice(0, FIRST_ROWS)
        const hidden = group.items.length - shown.length
        const bodyId = `deadline-group-${group.id}`
        return (
          <section key={group.id} className="deadline-group" data-group={group.id}>
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={bodyId}
                onClick={() =>
                  setCollapsed((previous) =>
                    previous.includes(group.id) ? previous.filter((id) => id !== group.id) : [...previous, group.id],
                  )
                }
              >
                <Icon size={15} aria-hidden="true" className="deadline-group-icon" />
                <span>{t(group.id)}</span>
                <span className="deadline-group-count">{group.total}</span>
                <ChevronDown size={14} aria-hidden="true" className="deadline-group-chevron" />
              </button>
            </h2>
            <div id={bodyId} hidden={!isOpen}>
              <ul>{shown.map(row)}</ul>
              {hidden > 0 && (
                <button
                  type="button"
                  className="deadline-group-more"
                  onClick={() => setExpanded((previous) => [...previous, group.id])}
                >
                  {t('showMore', { count: hidden })}
                </button>
              )}
              {hidden === 0 && group.total > group.items.length && (
                <p className="deadline-group-note">
                  {t('doneTruncated', { shown: group.items.length, count: group.total })}
                </p>
              )}
            </div>
          </section>
        )
      })}
    </section>
  )
}
