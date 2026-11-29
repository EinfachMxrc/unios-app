// SPDX-License-Identifier: AGPL-3.0-or-later

import { Code2, Layers, ListChecks } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useT } from '@/i18n/useT'

/** The three ways of studying, each with what waits there. */
export function LearningAreas({
  cardStatus,
  exercises,
}: {
  cardStatus: { mode: string; due: number } | null
  exercises: number | null
}) {
  const { t } = useT('learning')
  const cards = !cardStatus
    ? ''
    : cardStatus.mode !== 'integrated'
      ? t('areaCardsSetup')
      : cardStatus.due
        ? t('areaCardsDue', { count: cardStatus.due })
        : t('areaCardsDone')
  const areas = [
    { to: '/study', icon: Layers, title: t('areaCards'), text: cards, now: Boolean(cardStatus?.due) },
    {
      to: '/assessment',
      icon: ListChecks,
      title: t('areaExercises'),
      text: exercises ? t('areaExercisesReady', { count: exercises }) : t('areaExercisesText'),
      now: false,
    },
    { to: '/coding', icon: Code2, title: t('areaCoding'), text: t('areaCodingText'), now: false },
  ]
  return (
    <nav className="learning-areas" aria-label={t('areasLabel')}>
      {areas.map(({ to, icon: Icon, title, text, now }) => (
        <Link key={to} to={to} data-now={now || undefined}>
          <span className="learning-area-icon" aria-hidden="true">
            <Icon size={18} />
          </span>
          <strong>{title}</strong>
          <span>{text}</span>
        </Link>
      ))}
    </nav>
  )
}
