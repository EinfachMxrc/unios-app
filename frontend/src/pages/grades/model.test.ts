// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from 'vitest'
import { parseGrade, parseWeight, semesterBands, trimNumber, type Course, type Dashboard } from './model'

describe('typed grades and weights', () => {
  test('accepts a comma as decimal sign and treats an empty field as no value', () => {
    expect(parseGrade('1,7')).toBe('1.7')
    expect(parseGrade('  ')).toBeNull()
    expect(parseGrade('0')).toBe('0')
  })

  test('refuses what the server would refuse', () => {
    for (const text of ['eins', '-1', '1.234', '101']) expect(parseGrade(text)).toBeUndefined()
    expect(parseWeight('0')).toBeUndefined()
    expect(parseWeight('100')).toBe('100')
  })

  test('shortens decimals without touching whole numbers', () => {
    expect(trimNumber('70.00')).toBe('70')
    expect(trimNumber('33.30')).toBe('33.3')
    expect(trimNumber('100')).toBe('100')
    expect(trimNumber('100.00')).toBe('100')
  })
})

test('keeps every module in a band and lists only courses that still lack one', () => {
  const data = {
    semesters: [{ semester_id: 2, semester_name: 'Winter', is_current: true }],
    modules: [
      { id: 1, semester_id: 2, course_id: 7, archived_at: null },
      { id: 2, semester_id: null, course_id: null, archived_at: null, semester_name: null },
      { id: 3, semester_id: 2, course_id: 8, archived_at: '2026-10-01T00:00:00Z' },
    ],
  } as unknown as Dashboard
  const courses = [
    { id: 7, semester_id: 2 },
    { id: 8, semester_id: 2 },
    { id: 9, semester_id: 1 },
  ] as unknown as Course[]

  const bands = semesterBands(data, courses)

  expect(bands.map((band) => [band.id, band.modules.map((module) => module.id)])).toEqual([
    [2, [1, 3]],
    [null, [2]],
  ])
  expect(bands[0].courses.map((course) => course.id)).toEqual([8])
  expect(bands[1].courses).toEqual([])
})
