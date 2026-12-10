// SPDX-License-Identifier: AGPL-3.0-or-later

/* How one hit looks, in the palette and on the results page. */
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Code2,
  FileText,
  FolderKanban,
  GraduationCap,
  Highlighter,
  Inbox,
  Layers,
  ListChecks,
  ListTodo,
  Mail,
  Megaphone,
  NotebookPen,
  NotebookText,
  StickyNote,
  type LucideIcon,
} from 'lucide-react'
import { activeIntlLocale, dateFromApi } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { SearchHighlight, stripSnippetMarks } from '@/components/SearchHighlight'
import { useT } from '@/i18n/useT'
import type { HitKind, SearchHit } from './searchModel'

export const HIT_ICONS: Record<HitKind, LucideIcon> = {
  course: BookOpen,
  note: NotebookPen,
  course_note: NotebookText,
  jot: StickyNote,
  document: FileText,
  annotation: Highlighter,
  clip: Inbox,
  task: ListTodo,
  assignment: ClipboardList,
  event: CalendarDays,
  deadline: CalendarClock,
  exam: GraduationCap,
  card: Layers,
  announcement: Megaphone,
  project: FolderKanban,
  exercise: ListChecks,
  coding_task: Code2,
  assessment_task: ListChecks,
  mail: Mail,
}

export const KIND_LABELS = {
  course: 'kindCourse',
  note: 'kindNote',
  course_note: 'kindCourseNote',
  jot: 'kindJot',
  document: 'kindDocument',
  annotation: 'kindAnnotation',
  clip: 'kindClip',
  task: 'kindTask',
  assignment: 'kindAssignment',
  event: 'kindEvent',
  deadline: 'kindDeadline',
  exam: 'kindExam',
  card: 'kindCard',
  announcement: 'kindAnnouncement',
  project: 'kindProject',
  exercise: 'kindExercise',
  coding_task: 'kindCodingTask',
  assessment_task: 'kindAssessmentTask',
  mail: 'kindMail',
} as const

// Due or starting within this time counts as "now" and is shown in the warm colour.
const SOON_MILLISECONDS = 48 * 60 * 60 * 1000

function shortDate(value: Date): string {
  const sameYear = value.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat(activeIntlLocale(), {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(value)
}

function HitDate({ hit }: { hit: SearchHit }) {
  const { t } = useT('search')
  if (!hit.date || !hit.date_role) return null
  const value = dateFromApi(hit.date)
  const distance = value.getTime() - Date.now()
  const soon = hit.date_role !== 'updated' && !hit.done && Math.abs(distance) < SOON_MILLISECONDS
  const date = shortDate(value)
  return (
    <span className="hit-date" data-soon={soon || undefined}>
      {hit.date_role === 'due' ? t('dateDue', { date }) : date}
    </span>
  )
}

export function HitContent({ hit, query }: { hit: SearchHit; query: string }) {
  const { t } = useT('search')
  const Icon = hit.done ? CircleCheck : HIT_ICONS[hit.kind]
  const title = stripSnippetMarks(hit.title) || t('untitled')
  const excerpt = stripSnippetMarks(hit.excerpt ?? '')
  return (
    <>
      <span className="hit-icon" data-group={hit.group} aria-hidden="true">
        <Icon size={16} />
      </span>
      <span className="hit-text">
        <strong data-done={hit.done || undefined}>
          <SearchHighlight text={title} query={query} />
        </strong>
        <span className="hit-meta">
          <span>
            {t(KIND_LABELS[hit.kind])}
            {hit.page && hit.group === 'material' ? ` · ${t('pageOnly', { page: hit.page })}` : ''}
            {hit.done ? ` · ${t('stateDone')}` : ''}
            {hit.removed ? ` · ${t('stateRemoved')}` : ''}
          </span>
          {excerpt && excerpt !== title && (
            <span className="hit-excerpt">
              <SearchHighlight text={excerpt} query={query} />
            </span>
          )}
        </span>
      </span>
      <span className="hit-aside">
        {hit.course_id !== null && hit.course_name && hit.kind !== 'course' && (
          <CourseChip id={hit.course_id} name={hit.course_name} />
        )}
        <HitDate hit={hit} />
      </span>
    </>
  )
}
