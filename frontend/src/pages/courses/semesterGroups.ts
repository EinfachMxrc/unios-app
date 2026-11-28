// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CourseCard, CourseList } from '@/types'

export type SemesterGroup = {
  /** Stable key for remembering whether the group is folded. */
  key: string
  name: string | null
  current: boolean
  courses: CourseCard[]
}

/** The current semester first, then newer before older; courses without a semester come last. */
export function groupBySemester({ courses, semesters }: CourseList): SemesterGroup[] {
  const started = (value: string | null) => (value ? Date.parse(value) : 0)
  const ordered = [...semesters].sort(
    (a, b) => Number(b.is_current) - Number(a.is_current) || started(b.starts_at) - started(a.starts_at) || b.id - a.id,
  )
  const known = new Set(semesters.map((semester) => semester.id))
  const groups: SemesterGroup[] = ordered.map((semester) => ({
    key: String(semester.id),
    name: semester.name,
    current: semester.is_current,
    courses: courses.filter((course) => course.semester_id === semester.id),
  }))
  groups.push({
    key: 'none',
    name: null,
    current: false,
    courses: courses.filter((course) => course.semester_id === null || !known.has(course.semester_id)),
  })
  return groups.filter((group) => group.courses.length)
}

/** Without an explicit choice only the current semester is open (or the first one when none is current). */
export function isGroupOpen(group: SemesterGroup, index: number, groups: SemesterGroup[], choice?: boolean) {
  if (choice !== undefined) return choice
  return group.current || (index === 0 && !groups.some((item) => item.current))
}
