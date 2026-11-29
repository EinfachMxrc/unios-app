// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { GraduationCap, Plus } from 'lucide-react'
import { request, useApi } from '@/api'
import { Shell } from '@/components/Shell'
import { Empty, Failure, Loading } from '@/components/State'
import { Button } from '@/components/ui/button'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import type { CoursesResponse } from '@/types'
import { Figures } from './grades/Figures'
import { semesterBands, type Course, type Dashboard, type Module } from './grades/model'
import { ModuleCard } from './grades/ModuleCard'
import { ModuleForm, type ModulePreset } from './grades/ModuleForm'
import { PrimussPanel } from './grades/PrimussPanel'
import { ScenarioPanel } from './grades/ScenarioPanel'
import { SemesterBand } from './grades/SemesterBand'
import './GradesPage.css'

type Editing = { id: number } | { id: 'new'; preset: ModulePreset } | null

/** The grade report: headline figures, one fold per semester, one card per module. */
export function GradesPage() {
  const { t } = useT('grades')
  const [showArchived, setShowArchived] = useState(false)
  const path = `/api/grades${showArchived ? '?include_archived=true' : ''}`
  const { data, error, loading, reload } = useApi<Dashboard>(path)
  const { data: courses } = useApi<CoursesResponse>('/api/courses?all_semesters=true')
  const canWrite = useWritableHost()
  const [editing, setEditing] = useState<Editing>(null)
  const [generation, setGeneration] = useState(0)
  const editorSession = useRef(0)
  const [working, setWorking] = useState<number | null>(null)
  const [actionError, setActionError] = useState('')
  const courseList = courses?.courses ?? []
  const semesters = courses?.semesters ?? []

  function openEditor(next: Exclude<Editing, null>) {
    editorSession.current += 1
    setGeneration(editorSession.current)
    setEditing(next)
  }

  /** Closes the editor that finished, never one opened in the meantime. */
  function finished(session: number) {
    if (session === editorSession.current) {
      editorSession.current += 1
      setEditing(null)
    }
    reload()
  }

  async function archiveOrRestore(module: Module) {
    setWorking(module.id)
    setActionError('')
    try {
      await request(`/api/grades/${module.id}/${module.archived_at ? 'restore' : 'archive'}`, {
        method: 'POST',
        body: JSON.stringify({ expected_revision: module.revision }),
      })
      finished(editorSession.current)
    } catch (cause) {
      setActionError(extractApiErrorMessage(cause))
    } finally {
      setWorking(null)
    }
  }

  const record = (course: Course) =>
    openEditor({
      id: 'new',
      preset: {
        title: course.display_name || course.name,
        course_id: course.id,
        semester_id: course.semester_id,
      },
    })

  const bands = data ? semesterBands(data, courseList) : []
  const hasCurrent = bands.some((band) => band.semester?.is_current)

  return (
    <Shell title={t('pageTitle')} description={t('manualDataHint')}>
      <div className="grades-stack">
        {error && <Failure message={error} />}
        {actionError && <Failure message={actionError} />}
        {loading && !data && <Loading />}
        {data && (
          <>
            <Figures data={data} />
            <div className="grades-actions grades-toolbar">
              <Button disabled={!canWrite} onClick={() => openEditor({ id: 'new', preset: {} })}>
                <Plus size={15} aria-hidden="true" /> {t('addModuleButton')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={showArchived}
                onClick={() => setShowArchived(!showArchived)}
              >
                {showArchived ? t('hideArchivedButton') : t('showArchivedButton')}
              </Button>
              <Link className="subtle-link" to="/exams">
                {t('examsLink')}
              </Link>
            </div>
            {editing?.id === 'new' && (
              <section className="grade-card" aria-label={t('addModuleButton')}>
                <ModuleForm
                  key={`new-${generation}`}
                  preset={editing.preset}
                  semesters={semesters}
                  courses={courseList}
                  onDone={() => finished(generation)}
                />
              </section>
            )}
            {!data.modules.length && (
              <Empty icon={GraduationCap} title={t('emptyModulesTitle')} text={t('emptyModulesText')} />
            )}
            {bands.map((band, index) => (
              <SemesterBand
                key={band.id ?? 'none'}
                band={band}
                initiallyOpen={hasCurrent ? !!band.semester?.is_current : index === 0}
                onAdd={record}
              >
                {band.modules.map((module) => (
                  <ModuleCard
                    key={module.id}
                    module={module}
                    courses={courseList}
                    editing={editing?.id === module.id}
                    working={working === module.id}
                    onEdit={() => openEditor({ id: module.id })}
                    onArchive={() => void archiveOrRestore(module)}
                    form={{ generation, semesters, onDone: () => finished(generation) }}
                  />
                ))}
              </SemesterBand>
            ))}
            <ScenarioPanel modules={data.modules} />
            <PrimussPanel onGradesSynced={reload} />
          </>
        )}
      </div>
    </Shell>
  )
}
