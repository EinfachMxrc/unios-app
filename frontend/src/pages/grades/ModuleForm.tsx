// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { request } from '@/api'
import { Failure } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useRevisionDraft, type RevisionSnapshot } from '@/hooks/useRevisionDraft'
import { useT } from '@/i18n/useT'
import { queryClient } from '@/offlineCache'
import type { CoursesResponse } from '@/types'
import { GRADE_PATHS, type Module } from './model'

type Form = {
  title: string
  semester_id: string
  course_id: string
  ects: string
  grade: string
  weight: string
  attempt: string
  status: Module['status']
}
export type ModulePreset = { title?: string; semester_id?: number | null; course_id?: number | null }

function emptyForm(preset: ModulePreset): Form {
  return {
    title: preset.title ?? '',
    semester_id: String(preset.semester_id ?? ''),
    course_id: String(preset.course_id ?? ''),
    ects: '',
    grade: '',
    weight: '',
    attempt: '',
    status: 'open',
  }
}

function moduleForm(module: Module): Form {
  return {
    title: module.title,
    semester_id: String(module.semester_id ?? ''),
    course_id: String(module.course_id ?? ''),
    ects: module.ects,
    grade: module.grade ?? '',
    weight: module.weight ?? '',
    attempt: String(module.attempt ?? ''),
    status: module.status,
  }
}

export function ModuleForm({
  module,
  preset = {},
  semesters,
  courses,
  onDone,
}: {
  module?: Module
  preset?: ModulePreset
  semesters: CoursesResponse['semesters']
  courses: CoursesResponse['courses']
  onDone: () => void
}) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const [createdModule, setCreatedModule] = useState<Module | null>(null)
  const [blank] = useState(() => emptyForm(preset))
  const target = module ?? createdModule
  const draft = useRevisionDraft(module ? String(module.id) : 'new', {
    value: target ? moduleForm(target) : blank,
    revision: target?.revision ?? 0,
  })
  const form = draft.value ?? blank
  const save = useApiMutation<Module, RevisionSnapshot<Form>>(
    async (snapshot) => {
      const form = snapshot.value
      try {
        return await request<Module>(target ? `/api/grades/${target.id}` : '/api/grades', {
          method: target ? 'PUT' : 'POST',
          body: JSON.stringify({
            title: form.title.trim(),
            semester_id: form.semester_id ? Number(form.semester_id) : null,
            course_id: form.course_id ? Number(form.course_id) : null,
            ects: form.ects,
            grade: form.status === 'open' || !form.grade ? null : form.grade,
            weight: form.weight || null,
            attempt: form.attempt ? Number(form.attempt) : null,
            status: form.status,
            ...(target ? { expected_revision: snapshot.revision } : {}),
          }),
        })
      } catch (cause) {
        draft.failed(snapshot)
        GRADE_PATHS.forEach((path) => void queryClient.invalidateQueries({ queryKey: ['api', path] }))
        throw cause
      }
    },
    {
      invalidate: GRADE_PATHS,
      onSuccess: (updated, snapshot) => {
        if (!module) setCreatedModule(updated)
        if (draft.acknowledge(snapshot, { value: moduleForm(updated), revision: updated.revision })) onDone()
      },
    },
  )

  function change<K extends keyof Form>(key: K, value: Form[K]) {
    draft.change({ ...form, [key]: value, ...(key === 'status' && value === 'open' ? { grade: '' } : {}) })
  }

  return (
    <form
      className="grades-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!canWrite || target?.archived_at) return
        const snapshot = draft.begin()
        if (snapshot) save.mutate(snapshot)
      }}
    >
      {save.error && <Failure message={save.error} />}
      {draft.changed && (
        <div>
          <p role="status">{t('draftChanged')}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={draft.pending}
            onClick={() => {
              draft.discard()
              save.reset()
            }}
          >
            {t('discardDraftReload')}
          </Button>
        </div>
      )}
      <label>
        {t('moduleNameLabel')}
        <input required maxLength={300} value={form.title} onChange={(event) => change('title', event.target.value)} />
      </label>
      <label>
        {t('semesterLabel')}
        <select value={form.semester_id} onChange={(event) => change('semester_id', event.target.value)}>
          <option value="">{t('noSemesterOption')}</option>
          {semesters.map((semester) => (
            <option key={semester.id} value={semester.id}>
              {semester.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('courseLabel')}
        <select value={form.course_id} onChange={(event) => change('course_id', event.target.value)}>
          <option value="">{t('noCourseOption')}</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.display_name || course.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('ectsLabel')}
        <input
          type="number"
          required
          min="0.01"
          max="120"
          step="0.01"
          value={form.ects}
          onChange={(event) => change('ects', event.target.value)}
        />
      </label>
      <label>
        {t('statusLabel')}
        <select value={form.status} onChange={(event) => change('status', event.target.value as Module['status'])}>
          <option value="open">{t('statusOpen')}</option>
          <option value="passed">{t('statusPassed')}</option>
          <option value="failed">{t('statusFailed')}</option>
        </select>
      </label>
      <label>
        {t('actualGradeLabel')}
        <input
          type="number"
          min="0"
          max="100"
          step="0.01"
          disabled={form.status === 'open'}
          value={form.grade}
          onChange={(event) => change('grade', event.target.value)}
        />
      </label>
      <label>
        {t('attemptLabel')}
        <input
          type="number"
          min="1"
          max="20"
          step="1"
          value={form.attempt}
          onChange={(event) => change('attempt', event.target.value)}
        />
      </label>
      <label>
        {t('weightLabel')}
        <input
          type="number"
          min="0.01"
          max="1000"
          step="0.01"
          value={form.weight}
          onChange={(event) => change('weight', event.target.value)}
        />
      </label>
      <p className="muted-text grades-form-wide">{t('weightHint')}</p>
      <div className="grades-actions grades-form-wide">
        <Button type="submit" disabled={!canWrite || draft.pending || draft.changed || !!target?.archived_at}>
          {draft.pending ? t('savingButton') : t('saveModuleButton')}
        </Button>
        <Button type="button" variant="outline" disabled={draft.pending} onClick={onDone}>
          {t('cancelButton')}
        </Button>
      </div>
    </form>
  )
}
