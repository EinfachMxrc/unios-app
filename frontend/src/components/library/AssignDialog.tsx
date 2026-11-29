// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type SyntheticEvent } from 'react'
import { useApi } from '@/api'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/editor/StudioDialog'
import { Failure } from '@/components/State'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { courseName } from '@/lib/courseNames'
import { assignDropFile, assignLink, type LibraryFile } from '@/lib/library'
import type { CourseDetail, CoursesResponse } from '@/types'

export type Assigned =
  | { kind: 'file'; name: string; courseId: number; resourceId: number; createdVersion: boolean }
  | { kind: 'link'; name: string }

/** Puts a waiting file (into a course section) or a link into a course. */
export function AssignDialog({
  file,
  onClose,
  onAssigned,
}: {
  file: LibraryFile
  onClose: () => void
  onAssigned: (result: Assigned) => void
}) {
  const { t } = useT('library')
  const { data: courses, error: coursesError } = useApi<CoursesResponse>('/api/courses?all_semesters=true')
  const [courseChoice, setCourseChoice] = useState(file.course_id ? String(file.course_id) : '')
  const [sectionId, setSectionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const courseId = courseChoice || String(courses?.courses[0]?.id ?? '')
  const isFile = !file.clip_id
  const { data: detail, error: detailError } = useApi<CourseDetail>(`/api/courses/${courseId}`, {
    enabled: isFile && Boolean(courseId),
  })
  const ready = Boolean(courseId) && (!isFile || detail?.course.id === Number(courseId))

  async function submit(event: SyntheticEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setFailure('')
    try {
      if (file.clip_id) {
        await assignLink(file.clip_id, file.clip_revision ?? 1, Number(courseId))
        onAssigned({ kind: 'link', name: file.name })
      } else if (file.drop_name) {
        const result = await assignDropFile(file.drop_name, Number(courseId), sectionId ? Number(sectionId) : null)
        onAssigned({
          kind: 'file',
          name: file.drop_name,
          courseId: Number(courseId),
          resourceId: result.resource_id,
          createdVersion: result.created_version,
        })
      }
    } catch (cause) {
      setFailure(extractApiErrorMessage(cause))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent className="file-assign-dialog">
        <DialogTitle>{t('assignTitle')}</DialogTitle>
        <DialogDescription>{t(isFile ? 'assignText' : 'assignLinkText', { name: file.name })}</DialogDescription>
        {coursesError && <Failure message={coursesError} />}
        {detailError && <Failure message={detailError} />}
        {failure && <Failure message={failure} />}
        {courses && !courses.courses.length ? (
          <p className="muted-text">{t('needsCourse')}</p>
        ) : (
          <form className="form-stack" onSubmit={(event) => void submit(event)}>
            <label>
              {t('courseLabel')}
              <select
                className="native-select"
                value={courseId}
                disabled={busy || !courses}
                onChange={(event) => {
                  setCourseChoice(event.target.value)
                  setSectionId('')
                }}
              >
                {courses?.courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {courseName(course)}
                  </option>
                ))}
              </select>
            </label>
            {isFile && (
              <label>
                {t('sectionLabel')}
                <select
                  className="native-select"
                  value={sectionId}
                  disabled={busy || !ready}
                  onChange={(event) => setSectionId(event.target.value)}
                >
                  <option value="">{t('otherSection')}</option>
                  {ready &&
                    detail?.sections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="file-assign-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={!ready || busy}>
                {t('assignConfirm')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
