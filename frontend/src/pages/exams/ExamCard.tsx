// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, MapPin, Pencil } from 'lucide-react'
import { localDate } from '@/api'
import { CourseChip } from '@/components/CourseChip'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { changeExam, EXAM_DEPENDENTS, EXAM_STATUSES, type Exam, type ExamStatus } from '@/lib/exams'
import { courseHue } from '@/lib/courseHue'
import { ExamPreparation } from './ExamPreparation'
import { useRegistrationName } from './registration'

export type ExamCardKind = 'next' | 'ahead' | 'past'

export function useDistance() {
  const { t } = useT('exams')
  return (days: number) => {
    if (days === 0) return t('inDaysToday')
    return days > 0 ? t('inDays', { count: days }) : t('daysAgo', { count: -days })
  }
}

function StatusSwitch({ exam, disabled }: { exam: Exam; disabled: boolean }) {
  const { t } = useT('exams')
  const save = useApiMutation((status: ExamStatus) => changeExam(exam, { status }), { invalidate: EXAM_DEPENDENTS })
  return (
    <>
      <div className="view-switch exam-status" role="group" aria-label={t('statusLabel', { title: exam.title })}>
        {EXAM_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            data-status={status}
            aria-pressed={exam.status === status}
            disabled={disabled || save.pending}
            onClick={() => {
              if (exam.status !== status) save.mutate(status)
            }}
          >
            {t(`status_${status}`)}
          </button>
        ))}
      </div>
      {save.error && (
        <p role="alert" className="exam-error">
          {t('failed', { reason: save.error })}
        </p>
      )}
    </>
  )
}

/** One exam on the timeline. The next one is large and counts the days; past ones stay quiet. */
export function ExamCard({
  exam,
  kind,
  disabled,
  focused = false,
  onEdit,
}: {
  exam: Exam
  kind: ExamCardKind
  disabled: boolean
  /** A link pointed at this exam: it comes into view with its preparation open. */
  focused?: boolean
  onEdit: (exam: Exam) => void
}) {
  const { t } = useT('exams')
  const distance = useDistance()
  const registrationName = useRegistrationName()
  const [open, setOpen] = useState(focused)
  const panel = useId()
  const element = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focused) element.current?.scrollIntoView({ block: 'center' })
  }, [focused])
  const days = exam.days_until
  // A finished exam of the past is one quiet row; its status moves into the opened card.
  const quiet = kind === 'past' && exam.status === 'done'
  const facts = [
    exam.exam_at ? localDate(exam.exam_at, { hour: '2-digit', minute: '2-digit' }) : null,
    kind !== 'next' && days !== null ? distance(days) : null,
    exam.registration ? registrationName(exam.registration.status) : null,
    exam.decks.length ? t('deckCount', { count: exam.decks.length }) : null,
    exam.blocks.length ? t('blockCount', { count: exam.blocks.length }) : null,
  ].filter(Boolean)
  return (
    <article
      ref={element}
      id={`exam-${exam.id}`}
      className="exam-card"
      data-kind={kind}
      data-status={exam.status}
      data-quiet={quiet || undefined}
      data-hue={exam.course_id === null ? undefined : courseHue(exam.course_id)}
      aria-label={exam.title}
    >
      <div className="exam-card-main">
        <div className="exam-card-copy">
          {kind === 'next' && <p className="exam-next-label">{t('nextUp')}</p>}
          <h3>{exam.title}</h3>
          <div className="exam-card-tags">
            {exam.course_id !== null && exam.course_name && (
              <CourseChip id={exam.course_id} name={exam.course_name} link />
            )}
            {exam.grade && <span className="exam-tag exam-tag-grade">{t('gradeBadge', { grade: exam.grade })}</span>}
            {exam.source === 'primuss' && <span className="exam-tag">{t('sourcePrimuss')}</span>}
          </div>
          <p className="exam-card-facts">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
            {exam.location && (
              <span>
                <MapPin size={12} aria-hidden="true" /> {exam.location}
              </span>
            )}
          </p>
        </div>
        {kind === 'next' && days !== null && (
          <p className="exam-countdown">
            <strong>{days === 0 ? t('today') : days}</strong>{' '}
            <span>{days === 0 ? t('daysLeftToday') : t('daysLeft', { count: days })}</span>
          </p>
        )}
      </div>
      <div className="exam-card-actions">
        {!quiet && <StatusSwitch exam={exam} disabled={disabled} />}
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-controls={panel}
          aria-label={t('detailsFor', { title: exam.title })}
          onClick={() => setOpen((value) => !value)}
        >
          {t('details')}
          <ChevronDown size={14} aria-hidden="true" className="exam-chevron" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('editFor', { title: exam.title })}
          onClick={() => onEdit(exam)}
        >
          <Pencil size={14} aria-hidden="true" />
        </Button>
      </div>
      <div id={panel} className="exam-card-panel">
        {open && quiet && <StatusSwitch exam={exam} disabled={disabled} />}
        {open && <ExamPreparation exam={exam} disabled={disabled} />}
      </div>
    </article>
  )
}
