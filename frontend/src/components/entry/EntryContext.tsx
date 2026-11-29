// SPDX-License-Identifier: AGPL-3.0-or-later

import { Link } from 'react-router-dom'
import { BookOpen, CalendarClock, FileText, ListChecks, PenLine, Shapes, StickyNote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useApi } from '@/api'
import { Failure } from '@/components/State'
import { useT } from '@/i18n/useT'
import type { components } from '@/generated/api'

type ContextItem = components['schemas']['ContextItemView']

const KINDS = {
  course: ['relationCourse', BookOpen],
  resource: ['relationResource', FileText],
  note: ['relationNote', PenLine],
  jot: ['relationJot', StickyNote],
  assignment: ['relationAssignment', ListChecks],
  deadline: ['relationDeadline', CalendarClock],
  topic: ['relationTopic', Shapes],
  exercise: ['relationExercise', ListChecks],
} as const satisfies Record<string, readonly [string, LucideIcon]>

/** What an entry already belongs to: its course, source file, assignment and what grew out of it. */
export function EntryContext({ kind, id }: { kind: string; id: string }) {
  const { t } = useT('entry')
  const { data, error } = useApi<ContextItem[]>(`/api/links/${kind}/${id}/context`)
  if (error && !data) return <Failure message={error} />
  if (!Array.isArray(data) || !data.length) return null
  return (
    <div className="entry-context">
      <h4>{t('belongs')}</h4>
      <ul>
        {data.map((item) => {
          const [name, Icon] = KINDS[item.relation as keyof typeof KINDS] ?? (['relationOther', ListChecks] as const)
          return (
            <li key={`${item.relation}:${item.target.id}`}>
              <Link to={item.target.url} data-entry-title={item.target.title}>
                <Icon size={15} aria-hidden="true" />
                <span>
                  <small>{t(name)}</small>
                  <strong title={item.target.title}>{item.target.title}</strong>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
