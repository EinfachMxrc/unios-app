// SPDX-License-Identifier: AGPL-3.0-or-later

import type { components } from '@/generated/api'
import type { TypedT } from '@/i18n/useT'
import type { CoursesResponse } from '@/types'

type Schema = components['schemas']
export type Module = Schema['GradeModuleView']
export type Part = Schema['GradeComponentView']
export type Dashboard = Schema['GradeDashboard']
export type Semester = Schema['SemesterEctsView']
export type Course = CoursesResponse['courses'][number]

export const GRADE_PATHS = ['/api/grades', '/api/grades?include_archived=true', '/api/exams'] as const
const MAX_GRADE = 100
const MAX_WEIGHT = 100

export function statusLabels(t: TypedT<'grades'>): Record<Module['status'], string> {
  return { open: t('statusOpen'), passed: t('statusPassed'), failed: t('statusFailed') }
}

export function meanLabel(basis: Dashboard['average_basis'], t: TypedT<'grades'>) {
  if (basis === 'entered_weight') return t('meanEnteredWeight')
  if (basis === 'ects') return t('meanEctsWeighted')
  return t('meanNoGrades')
}

export type Band = {
  id: number | null
  name: string | null
  semester: Semester | null
  modules: Module[]
  /** Courses of this semester that have no module yet. */
  courses: Course[]
}

/** One band per semester in the server's order (newest first); nothing a module belongs to gets lost. */
export function semesterBands(data: Dashboard, courses: readonly Course[]): Band[] {
  const modules = data.modules ?? []
  const ids: (number | null)[] = (data.semesters ?? []).map((row) => row.semester_id)
  for (const module of modules) {
    const id = module.semester_id ?? null
    if (!ids.includes(id)) ids.push(id)
  }
  const covered = new Set(modules.filter((module) => !module.archived_at).map((module) => module.course_id))
  return ids.map((id) => {
    const semester = data.semesters?.find((row) => row.semester_id === id) ?? null
    const members = modules.filter((module) => (module.semester_id ?? null) === id)
    return {
      id,
      name: semester?.semester_name ?? members[0]?.semester_name ?? null,
      semester,
      modules: members,
      courses: id === null ? [] : courses.filter((course) => course.semester_id === id && !covered.has(course.id)),
    }
  })
}

/**
 * Reads a typed number: a comma counts as the decimal sign. Returns ``null`` for an
 * empty field and ``undefined`` for anything the server would refuse.
 */
function decimal(text: string, min: number, max: number): string | null | undefined {
  const cleaned = text.trim().replace(',', '.')
  if (!cleaned) return null
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return undefined
  const value = Number(cleaned)
  return value >= min && value <= max ? cleaned : undefined
}

export const parseGrade = (text: string) => decimal(text, 0, MAX_GRADE)
export const parseWeight = (text: string) => decimal(text, 0.01, MAX_WEIGHT)

/** "70.00" reads as "70", "33.30" as "33.3"; whole numbers such as "100" stay untouched. */
export const trimNumber = (value: string) => (value.includes('.') ? value.replace(/\.?0+$/, '') : value)
