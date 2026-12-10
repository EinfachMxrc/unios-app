// SPDX-License-Identifier: AGPL-3.0-or-later
import { Minus, Plus } from 'lucide-react'
import { useT } from '@/i18n/useT'

/** The height of an hour in the time grid: fitted to the teaching day, or chosen by hand. */
export function CalendarZoom({
  fit,
  hourPx,
  disabled,
  onFit,
  onResize,
}: {
  fit: boolean
  hourPx: number
  disabled: boolean
  onFit: () => void
  onResize: (hourPx: number) => void
}) {
  const { t } = useT('calendarWorkspace')
  return (
    <div className="calendar-zoom" role="group" aria-label={t('zoomLabel')}>
      <button
        type="button"
        className="calendar-fit"
        disabled={disabled}
        aria-label={t('fitView')}
        aria-pressed={fit}
        onClick={onFit}
      >
        {t('fit')}
      </button>
      <button
        type="button"
        disabled={hourPx <= 40 || disabled}
        aria-label={t('zoomOut')}
        onClick={() => onResize(hourPx - 8)}
      >
        <Minus size={14} />
      </button>
      <button type="button" disabled={disabled} aria-label={t('zoomReset')} onClick={() => onResize(64)}>
        {Math.round((hourPx / 64) * 100)}%
      </button>
      <button
        type="button"
        disabled={hourPx >= 112 || disabled}
        aria-label={t('zoomIn')}
        onClick={() => onResize(hourPx + 8)}
      >
        <Plus size={14} />
      </button>
    </div>
  )
}
