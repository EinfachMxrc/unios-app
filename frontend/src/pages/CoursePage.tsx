// SPDX-License-Identifier: AGPL-3.0-or-later
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Award, Bell, ClipboardList, FileText, Layers, NotebookPen, Plus } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useApi } from '@/api'
import { AddonWidgetSlot } from '@/addons/AddonWidgetSlot'
import { CourseMaterialPanel } from '@/components/CourseMaterialPanel'
import { CourseOfflinePanel } from '@/components/CourseOfflinePanel'
import { PinButton } from '@/components/PinButton'
import { EntityActivity } from '@/components/EntityActivity'
import { LinkedItems } from '@/components/LinkedItems'
import { ScrollTabs } from '@/components/ScrollTabs'
import { Shell } from '@/components/Shell'
import { Failure, Loading, Panel } from '@/components/State'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useAnchorScroll } from '@/hooks/useAnchorScroll'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { courseHue } from '@/lib/courseHue'
import { courseName } from '@/lib/courseNames'
import { focusPath } from '@/lib/learningFocus'
import { beginNewFreeNote } from '@/lib/sourceNoteSave'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { CourseDetail, CourseSummary, NotesResponse } from '@/types'
import { CourseContents } from './course/CourseContents'
import { CourseDesk } from './course/CourseDesk'
import { CourseGrades } from './course/CourseGrades'
import { CourseGroups } from './course/CourseGroups'
import { CourseNotes } from './course/CourseNotes'
import { CoursePosts } from './course/CoursePosts'
import { CourseSettings } from './course/CourseSettings'
import { CourseTaskDrawer } from './course/CourseTaskDrawer'
import { CourseTasks } from './course/CourseTasks'
import { CourseTiles } from './course/CourseTiles'
import { taskRows } from './course/taskRows'
import { MoodleLink } from './course/MoodleLink'
import { useCourseActions } from './course/useCourseActions'
import './CoursePage.css'
import './course/ResourceArrival.css'

const CourseCollections = lazy(() =>
  import('./course/CourseCollections').then((module) => ({ default: module.CourseCollections })),
)

const TABS = {
  materials: FileText,
  tasks: ClipboardList,
  grades: Award,
  posts: Bell,
  notes: NotebookPen,
  views: Layers,
} as const
type Tab = keyof typeof TABS
const isTab = (value: string): value is Tab => value in TABS

export function CoursePage() {
  const canWrite = useWritableHost()
  const { t } = useT('courses')
  const { t: workspace } = useT('studyWorkspace')
  const { t: nav } = useT('nav')
  const { id } = useParams()
  const location = useLocation()
  const { hash } = location
  const navigate = useNavigate()
  const [view, setView] = useWorkspaceState<string>(`course:${id}:view`, 'materials')
  const requested = hash.startsWith('#resource-') ? 'materials' : hash.startsWith('#assignment-') ? 'tasks' : view
  // Sessions saved before the overview became the tiles open the contents.
  const tab: Tab = isTab(requested) ? requested : 'materials'
  const [materialOffset, setMaterialOffset] = useWorkspaceState(`course:${id}:material-offset`, 0)
  const [noteOffset, setNoteOffset] = useWorkspaceState(`course:${id}:note-offset`, 0)
  const [search, setSearch] = useWorkspaceState(`course:${id}:search`, '')
  const settledSearch = useDebouncedValue(search)
  const materialParams = new URLSearchParams()
  if (tab === 'materials' && materialOffset) materialParams.set('offset', String(materialOffset))
  if (tab === 'materials' && settledSearch) materialParams.set('q', settledSearch)
  const targetResource = /^#resource-(\d+)$/.exec(hash)?.[1]
  if (targetResource) {
    materialParams.set('resource_id', targetResource)
    materialParams.delete('offset')
    materialParams.delete('q')
  }
  const { data, error, loading, updatedAt, reload } = useApi<CourseDetail>(
    `/api/courses/${id}${materialParams.size ? `?${materialParams}` : ''}`,
    { retainScope: `course:${id}` },
  )
  const summary = useApi<CourseSummary>(`/api/courses/${id}/summary`, { retainScope: `course:${id}` })
  const notes = useApi<NotesResponse>(
    `/api/notes?course_id=${id}${tab === 'notes' && noteOffset ? `&offset=${noteOffset}` : ''}`,
  )
  useAnchorScroll(data?.course.id === Number(id), updatedAt)
  const reloadAll = () => {
    reload()
    summary.reload()
  }
  const actions = useCourseActions(id, data, reloadAll)
  const [historyOpen, setHistoryOpen] = useWorkspaceState(`course:${id}:history`, false)
  const [activeAssignmentId, setActiveAssignmentId] = useState<number | null>(null)
  useEffect(() => {
    const assignmentId = /^#assignment-(\d+)$/.exec(hash)?.[1]
    setActiveAssignmentId(assignmentId ? Number(assignmentId) : null)
  }, [hash, data?.course.id])
  if (data && ['mycampus', 'primuss_portal'].includes(data.course.source)) {
    return <Navigate to={`/university-documents?collection=${data.course.id}`} replace />
  }
  const course = summary.data?.course_id === Number(id) ? summary.data : null
  const rows = data ? taskRows(data.assignments, course) : []
  const activeRow = rows.find((row) => row.assignment.id === activeAssignmentId)
  const show = (next: Tab) => {
    setView(next)
    if (hash) navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true })
  }
  const counts: Record<Tab, number | undefined> = {
    materials: data?.page?.total ?? data?.resources.length,
    tasks: rows.filter((row) => row.state !== 'removed').length,
    grades: course ? course.grade_items.filter((item) => item.grade).length + course.exam_grades.length : undefined,
    posts: course?.posts.length ?? data?.announcements.length,
    notes: notes.data?.page?.total ?? notes.data?.notes.length,
    views: undefined,
  }
  const needsSummary = (content: (value: CourseSummary) => ReactNode) =>
    course ? content(course) : summary.error ? <Failure message={summary.error} /> : <Loading variant="rows" />

  return (
    <Shell
      title={data ? courseName(data.course) : t('singular')}
      eyebrow={t('eyebrowDetail')}
      headingHue={data ? courseHue(data.course.id) : undefined}
      description={
        data
          ? [
              data.semesters.find((item) => item.id === data.course.semester_id)?.name ?? t('withoutSemester'),
              t('heroMaterials', { count: data.page?.total ?? data.resources.length }),
              t('heroTasks', { count: data.assignments.length }),
            ].join(' · ')
          : undefined
      }
      cachedAt={updatedAt}
      breadcrumbs={[
        { label: nav('courses'), to: '/courses' },
        { label: data ? courseName(data.course) : t('singular') },
      ]}
      actions={
        <div className="page-actions">
          <Link className="subtle-link" to="/courses">
            {t('allCourses')}
          </Link>
          {data && (
            <div className="course-header-actions">
              <MoodleLink url={course?.moodle_url} className="course-banner-link" />
              <PinButton kind="course" id={data.course.id} showLabel />
              {tab !== 'materials' && (
                <Button asChild variant="ghost">
                  <Link to={focusPath({ kind: 'course', id: data.course.id })}>
                    {workspace('open')} <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </Button>
              )}
              {canWrite && (
                <Link
                  className="course-new-note"
                  to={`/notes?new=1&course_id=${id}`}
                  onClick={() => beginNewFreeNote(Number(id))}
                >
                  <Plus size={16} />
                  {t('newNote')}
                </Link>
              )}
              <CourseSettings detail={data} actions={actions} canWrite={canWrite} reload={reloadAll} />
            </div>
          )}
        </div>
      }
    >
      {activeRow && data && (
        <CourseTaskDrawer
          key={activeRow.assignment.id}
          course={data.course}
          row={activeRow}
          canWrite={canWrite}
          onSaved={reloadAll}
          onClose={() => {
            setActiveAssignmentId(null)
            // A hand-in check inside the drawer may have changed the state.
            summary.reload()
            if (window.location.hash.startsWith('#assignment-')) show('tasks')
          }}
        />
      )}
      {actions.actionError && <Failure message={actions.actionError} />}
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <Failure message={error} />
      ) : (
        data && (
          <div className={`course-workspace view-${tab}`}>
            {!data.course.is_active && (
              <p className="course-inactive-note">
                <Badge>{t('inactive')}</Badge> {t('inactiveHint')}
              </p>
            )}
            {course && <CourseTiles summary={course} rows={rows} onShow={show} />}
            <ScrollTabs className="course-tabs" label={t('courseViews')}>
              {(Object.keys(TABS) as Tab[]).map((name) => {
                const Icon = TABS[name]
                return (
                  <Link
                    key={name}
                    to={`/courses/${id}`}
                    aria-current={tab === name ? 'page' : undefined}
                    onClick={() => setView(name)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {t(`tab_${name}`)}
                    <span>{counts[name]}</span>
                  </Link>
                )
              })}
            </ScrollTabs>
            {tab === 'materials' && (
              <>
                <CourseDesk detail={data} notes={notes.data ?? undefined} />
                <CourseGroups key={data.course.id} detail={data} actions={actions} canWrite={canWrite} />
                <CourseContents
                  detail={data}
                  canWrite={canWrite}
                  courseId={id}
                  moodleUrl={course?.moodle_url}
                  search={search}
                  onSearch={(value) => {
                    setMaterialOffset(0)
                    setSearch(value)
                    setView('materials')
                  }}
                  onPage={(offset) => {
                    setMaterialOffset(offset)
                    setSearch('')
                    setView('materials')
                  }}
                />
              </>
            )}
            {tab === 'tasks' && (
              <div id="course-tasks" className="course-task-section">
                <CourseTasks rows={rows} onOpen={setActiveAssignmentId} />
              </div>
            )}
            {tab === 'grades' &&
              needsSummary((value) => <CourseGrades summary={value} onOpenTask={setActiveAssignmentId} />)}
            {tab === 'posts' && needsSummary((value) => <CoursePosts posts={value.posts} />)}
            {tab === 'notes' && <CourseNotes courseId={id} notes={notes} canWrite={canWrite} onPage={setNoteOffset} />}
            {tab === 'views' && (
              <Suspense fallback={<Loading variant="rows" />}>
                <CourseCollections courseId={data.course.id} />
              </Suspense>
            )}
            {tab !== 'views' && <CourseOfflinePanel detail={data} notes={notes.data} />}
            {tab === 'materials' && (
              <>
                <details className="course-tools">
                  <summary>
                    {t('moreTools')} <span>{t('moreToolsHint')}</span>
                  </summary>
                  <div className="course-tools-content">
                    <CourseMaterialPanel key={id} courseId={Number(id)} />
                    <Panel title={t('relations')}>
                      <LinkedItems kind="course" id={String(data.course.id)} />
                    </Panel>
                  </div>
                </details>
                <details
                  className="course-history"
                  open={historyOpen}
                  onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
                >
                  <summary>{t('courseHistory')}</summary>
                  {historyOpen && <EntityActivity kind="course" id={String(data.course.id)} />}
                </details>
              </>
            )}
            <AddonWidgetSlot slot="course.tools" courseId={data.course.id} />
            <AddonWidgetSlot slot="course.sidebar" courseId={data.course.id} />
          </div>
        )
      )}
    </Shell>
  )
}
