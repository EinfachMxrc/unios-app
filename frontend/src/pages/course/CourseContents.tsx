// SPDX-License-Identifier: AGPL-3.0-or-later
import { ChevronDown, FileText } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ListPagination } from '@/components/ListPagination'
import { Empty, Panel } from '@/components/State'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/useT'
import { useWorkspaceState } from '@/lib/workspaceState'
import type { CourseDetail } from '@/types'
import { CourseResourceList } from './CourseResourceList'
import { MoodleLink } from './MoodleLink'

const NONE: string[] = []

/** Moodle's own structure: one foldable block per section with its files, links and pages. */
export function CourseContents({
  detail,
  canWrite,
  courseId,
  moodleUrl,
  search,
  onSearch,
  onPage,
}: {
  detail: CourseDetail
  canWrite: boolean
  courseId: string | undefined
  moodleUrl: string | null | undefined
  search: string
  onSearch: (value: string) => void
  onPage: (offset: number) => void
}) {
  const { t } = useT('courses')
  const location = useLocation()
  const navigate = useNavigate()
  const { hash } = location
  const [folded, setFolded] = useWorkspaceState(`course:${courseId}:folded-sections`, NONE)
  const targetId = Number(/^#resource-(\d+)$/.exec(hash)?.[1] ?? 0)
  // What Moodle no longer offers stays available, folded away below the current material.
  const current = detail.resources.filter((item) => !item.removed_upstream)
  const gone = detail.resources.filter((item) => item.removed_upstream)
  const materials = current.filter((item) => item.group_category !== 'other_group')
  const others = current.filter((item) => item.group_category === 'other_group')
  const [goneShown, setGoneShown] = useState(false)
  // A search result and a linked file are never hidden.
  const goneOpen = goneShown || Boolean(search.trim()) || gone.some((item) => item.id === targetId)
  const position = new Map(detail.sections.map((section) => [section.id, section.position]))
  const sections = [...new Set(materials.map((item) => item.section_id))].sort(
    (a, b) => (position.get(a ?? -1) ?? 0) - (position.get(b ?? -1) ?? 0),
  )
  const keys = sections.map((id) => String(id ?? 'other'))
  const allFolded = keys.length > 0 && keys.every((key) => folded.includes(key))
  const leaveTarget = () => {
    if (targetId) navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true })
  }

  return (
    <>
      <div id="course-materials" className="course-materials">
        <div className="course-toolbar">
          <input
            className="course-material-search"
            type="search"
            aria-label={t('searchMaterials')}
            placeholder={t('searchMaterials')}
            value={targetId ? '' : search}
            maxLength={200}
            onChange={(event) => {
              onSearch(event.target.value)
              leaveTarget()
            }}
          />
          {keys.length > 1 && (
            <Button variant="ghost" size="sm" onClick={() => setFolded(allFolded ? NONE : keys)}>
              {allFolded ? t('expandAll') : t('collapseAll')}
            </Button>
          )}
          <MoodleLink url={moodleUrl} />
        </div>
        {sections.map((sectionId) => {
          const key = String(sectionId ?? 'other')
          const items = materials.filter((item) => item.section_id === sectionId)
          // A search result and a linked file are never hidden in a folded block.
          const open = !folded.includes(key) || Boolean(search.trim()) || items.some((item) => item.id === targetId)
          const body = `section-${key}`
          return (
            <section className="course-material-group" key={key}>
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={body}
                  onClick={() => setFolded(open ? [...folded, key] : folded.filter((item) => item !== key))}
                >
                  <ChevronDown size={16} aria-hidden="true" />
                  <span>{detail.sections.find((item) => item.id === sectionId)?.name ?? t('otherSection')}</span>
                  <small>{t('itemCount', { count: items.length })}</small>
                </button>
              </h2>
              <div id={body} hidden={!open}>
                {open && (
                  <CourseResourceList
                    detail={detail}
                    hash={hash}
                    canWrite={canWrite}
                    courseId={courseId}
                    resources={items}
                    grouped
                  />
                )}
              </div>
            </section>
          )
        })}
        {gone.length > 0 && (
          <section className="course-material-group">
            <h2>
              <button
                type="button"
                aria-expanded={goneOpen}
                aria-controls="section-gone"
                onClick={() => {
                  setGoneShown(!goneOpen)
                  if (goneOpen) leaveTarget()
                }}
              >
                <ChevronDown size={16} aria-hidden="true" />
                <span>{t('taskGroup_removed')}</span>
                <small>{t('itemCount', { count: gone.length })}</small>
              </button>
            </h2>
            <div id="section-gone" hidden={!goneOpen}>
              {goneOpen && (
                <CourseResourceList
                  detail={detail}
                  hash={hash}
                  canWrite={canWrite}
                  courseId={courseId}
                  resources={gone}
                  grouped
                />
              )}
            </div>
          </section>
        )}
        {materials.length === 0 &&
          gone.length === 0 &&
          (search.trim() && !targetId ? (
            <p className="muted-text">{t('noMatchingMaterials')}</p>
          ) : (
            <Empty icon={FileText} title={t('noMaterialsTitle')} text={t('noMaterialsText')} />
          ))}
        <ListPagination
          page={detail.page}
          onPage={(offset) => {
            onPage(offset)
            leaveTarget()
          }}
        />
      </div>
      {others.length > 0 && (
        <div className="course-materials-extra">
          <Panel title={t('otherGroupsMaterialTitle')}>
            <CourseResourceList
              detail={detail}
              hash={hash}
              canWrite={canWrite}
              courseId={courseId}
              resources={others}
            />
          </Panel>
        </div>
      )}
    </>
  )
}
