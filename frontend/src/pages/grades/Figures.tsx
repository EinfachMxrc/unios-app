// SPDX-License-Identifier: AGPL-3.0-or-later

import { useT } from '@/i18n/useT'
import { meanLabel, type Dashboard } from './model'

const FULL = 100

/** The report's headline: the average over everything, the running semester and the credits. */
export function Figures({ data }: { data: Dashboard }) {
  const { t } = useT('grades')
  const current = data.semesters?.find((semester) => semester.is_current)
  const planned = Number(data.overall.planned_ects)
  const share = planned > 0 ? Math.min(FULL, (Number(data.overall.earned_ects) / planned) * FULL) : 0
  return (
    <section className="grades-summary" aria-label={t('progressPanelTitle')}>
      <div className="grades-figure" data-figure="overall">
        <span>{t('averageGradeLabel')}</span>
        <strong>{data.average ?? '–'}</strong>
        <small>{meanLabel(data.average_basis, t)}</small>
      </div>
      <div className="grades-figure" data-figure="current">
        <span>{t('currentSemesterLabel')}</span>
        <strong>{current?.average ?? '–'}</strong>
        <small>
          {current
            ? t('currentSemesterLine', {
                name: current.semester_name ?? t('noSemesterName'),
                graded: current.graded_count,
                total: current.module_count,
              })
            : t('noCurrentSemester')}
        </small>
      </div>
      <div className="grades-figure" data-figure="ects">
        <span>{t('earnedEctsLabel')}</span>
        <strong>
          {data.overall.earned_ects} / {data.overall.planned_ects}
        </strong>
        <span
          className="grades-meter"
          role="progressbar"
          aria-label={t('earnedEctsLabel')}
          aria-valuemin={0}
          aria-valuemax={FULL}
          aria-valuenow={Math.round(share)}
        >
          <span style={{ width: `${share}%` }} />
        </span>
        <small>{t('ectsShare', { share: Math.round(share) })}</small>
      </div>
      {!data.weighting_complete && data.average && (
        <p className="muted-text grades-summary-note">{t('incompleteWeightingHint')}</p>
      )}
    </section>
  )
}
