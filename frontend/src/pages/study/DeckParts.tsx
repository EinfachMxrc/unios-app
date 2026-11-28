// SPDX-License-Identifier: AGPL-3.0-or-later

import { CalendarClock } from 'lucide-react'
import { useT } from '@/i18n/useT'
import type { StudyCounts } from '@/studyTypes'
import { daysUntil, type DeckSummary } from './deckModel'

const STATES = ['new', 'learning', 'review'] as const
export type StudyState = (typeof STATES)[number]

/** New, learning and due counts, always with their word; colour only supports it. */
export function DeckCounts({ counts, large = false }: { counts: StudyCounts; large?: boolean }) {
  const { t } = useT('study')
  const labels = { new: t('stateNew'), learning: t('stateLearning'), review: t('stateReview') }
  return (
    <ul className={`deck-counts${large ? ' deck-counts-large' : ''}`} aria-label={t('countsSummary', counts)}>
      {STATES.map((state) => (
        <li key={state} data-state={state} data-empty={counts[state] === 0 || undefined}>
          <strong>{counts[state]}</strong>
          <span>{labels[state]}</span>
        </li>
      ))}
    </ul>
  )
}

/** The exam a deck prepares for and how close it is. */
export function ExamLine({ exam }: { exam: NonNullable<DeckSummary['exam']> }) {
  const { t } = useT('study')
  const days = daysUntil(exam.exam_at)
  const when = days <= 0 ? t('examToday') : t('examInDays', { count: days })
  return (
    <p className="deck-exam" data-soon={days <= 14 || undefined}>
      <CalendarClock size={14} aria-hidden="true" />
      <span>{exam.title}</span>
      <strong>{when}</strong>
    </p>
  )
}
