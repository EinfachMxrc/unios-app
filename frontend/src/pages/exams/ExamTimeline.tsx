// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { localDate } from '@/api'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { PAST_SHOWN, type Exam, type Timeline } from '@/lib/exams'
import { ExamCard, type ExamCardKind } from './ExamCard'

type Shared = { disabled: boolean; focusId: number | null; onEdit: (exam: Exam) => void }

function Row({ exam, kind, focusId, ...shared }: Shared & { exam: Exam; kind: ExamCardKind }) {
  return (
    <li className="exam-row" data-kind={kind}>
      <div className="exam-date">
        {exam.exam_at && (
          <time dateTime={exam.exam_at}>
            <strong>{localDate(exam.exam_at, { day: '2-digit', month: 'short' })}</strong>
            <span>{localDate(exam.exam_at, { weekday: 'short', year: 'numeric' })}</span>
          </time>
        )}
      </div>
      <span className="exam-node" aria-hidden="true" />
      <ExamCard exam={exam} kind={kind} focused={exam.id === focusId} {...shared} />
    </li>
  )
}

/** One strict order: past exams above the today marker, everything coming below it. */
export function ExamTimeline({
  groups,
  nextId,
  today,
  ...shared
}: Shared & { groups: Timeline; nextId: number | null; today: string }) {
  const { t } = useT('exams')
  // A link to an older exam unfolds the past, otherwise there would be nothing to show.
  const [allPast, setAllPast] = useState(() => groups.past.slice(0, -PAST_SHOWN).some((e) => e.id === shared.focusId))
  const past = allPast ? groups.past : groups.past.slice(-PAST_SHOWN)
  const hidden = groups.past.length - past.length
  return (
    <>
      {hidden > 0 && (
        <Button variant="ghost" size="sm" className="exam-older" onClick={() => setAllPast(true)}>
          {t('olderButton', { count: hidden })}
        </Button>
      )}
      <ol className="exam-timeline" aria-label={t('timelineLabel')}>
        {past.map((exam) => (
          <Row key={exam.id} exam={exam} kind="past" {...shared} />
        ))}
        <li className="exam-today">
          <div className="exam-date">
            <strong>{t('today')}</strong>
          </div>
          <span className="exam-node" aria-hidden="true" />
          <p>
            <time dateTime={today}>
              {localDate(`${today}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}
            </time>
            {!groups.ahead.length && <span>{t('nothingAhead')}</span>}
          </p>
        </li>
        {groups.ahead.map((exam) => (
          <Row key={exam.id} exam={exam} kind={exam.id === nextId ? 'next' : 'ahead'} {...shared} />
        ))}
      </ol>
    </>
  )
}
