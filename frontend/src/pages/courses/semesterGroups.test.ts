// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import type { CourseCard, CourseList } from '@/types'
import { groupBySemester, isGroupOpen } from './semesterGroups'

const course = (id: number, semester: number | null) => ({ id, semester_id: semester }) as CourseCard
const semester = (id: number, current: boolean, starts: string | null = null) => ({
  id,
  name: `S${id}`,
  is_current: current,
  starts_at: starts,
  ends_at: null,
})

describe('groupBySemester', () => {
  it('puts the current semester first, then newer ones, and courses without one last', () => {
    const list: CourseList = {
      semesters: [
        semester(1, false, '2025-10-01T00:00:00Z'),
        semester(2, true, '2026-04-01T00:00:00Z'),
        semester(3, false, '2026-10-01T00:00:00Z'),
        semester(4, false),
      ],
      courses: [course(10, null), course(11, 1), course(12, 2), course(13, 3), course(14, 99)],
    }
    const groups = groupBySemester(list)
    expect(groups.map((group) => group.key)).toEqual(['2', '3', '1', 'none'])
    expect(groups.at(-1)?.courses.map((item) => item.id)).toEqual([10, 14])
  })

  it('opens only the current semester unless the reader chose otherwise', () => {
    const groups = groupBySemester({
      semesters: [semester(1, false), semester(2, true)],
      courses: [course(1, 1), course(2, 2)],
    })
    expect(groups.map((group, index) => isGroupOpen(group, index, groups))).toEqual([true, false])
    expect(isGroupOpen(groups[0]!, 0, groups, false)).toBe(false)
    expect(isGroupOpen(groups[1]!, 1, groups, true)).toBe(true)
  })

  it('opens the newest group when no semester is marked as current', () => {
    const groups = groupBySemester({ semesters: [semester(1, false)], courses: [course(1, 1), course(2, null)] })
    expect(groups.map((group, index) => isGroupOpen(group, index, groups))).toEqual([true, false])
  })
})
