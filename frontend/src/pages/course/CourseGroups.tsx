// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import type { CourseDetail } from '@/types'
import type { useCourseActions } from './useCourseActions'

/** Which Moodle sections belong to the own group; unconfirmed suggestions stay visible. */
export function CourseGroups({
  detail,
  actions,
  canWrite,
}: {
  detail: CourseDetail
  actions: ReturnType<typeof useCourseActions>
  canWrite: boolean
}) {
  const { t } = useT('courses')
  const { busy, downloadOther, changeGroup, changeGroupDownload } = actions
  const pending = detail.group_assignments.some((item) => item.needs_confirmation)
  // Opens by itself while a suggestion waits and stays as the reader left it.
  const [open, setOpen] = useState(pending)
  if (!detail.group_assignments.length) return null
  const sectionName = (id: number) => detail.sections.find((section) => section.id === id)?.name
  return (
    <details className="course-group-settings" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        {t('groupAssignmentTitle')}
        {pending && <Badge className="status-badge warn">{t('needsConfirmation')}</Badge>}
      </summary>
      <div className="course-group-body">
        <p className="muted-text mb-4">{t('groupAssignmentDescription')}</p>
        {detail.group_assignments.map((item) => (
          <div className="group-assignment" key={item.section_id}>
            <div>
              <strong>{sectionName(item.section_id)}</strong>
              {item.needs_confirmation && <Badge className="ml-2 status-badge warn">{t('needsConfirmation')}</Badge>}
              {item.suggested_status && item.needs_confirmation && (
                <span className="row-subtitle">
                  {t('suggestionLabel')}{' '}
                  {item.suggested_status === 'own_group'
                    ? t('ownGroup')
                    : item.suggested_status === 'other_group'
                      ? t('otherGroup')
                      : t('unclear')}
                </span>
              )}
            </div>
            <select
              className="native-select"
              aria-label={t('groupForLabel', { section: sectionName(item.section_id) })}
              value={item.status}
              onChange={(event) => changeGroup(item.section_id, event.target.value)}
              disabled={busy || !canWrite}
            >
              <option value="unassigned" disabled>
                {t('assignGroup')}
              </option>
              <option value="own_group">{t('ownGroup')}</option>
              <option value="other_group">{t('otherGroup')}</option>
              <option value="general">{t('general')}</option>
            </select>
            {item.needs_confirmation && item.status !== 'unassigned' && (
              <Button
                variant="outline"
                disabled={busy || !canWrite}
                onClick={() => changeGroup(item.section_id, item.status)}
              >
                {t('confirmSuggestion')}
              </Button>
            )}
          </div>
        ))}
        <label className="group-download">
          <input
            type="checkbox"
            checked={downloadOther ?? detail.course.download_other_groups}
            disabled={busy || !canWrite}
            onChange={(event) => changeGroupDownload(event.target.checked)}
          />{' '}
          {t('downloadOtherGroups')}
        </label>
      </div>
    </details>
  )
}
