// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Assignment, CoursePost, CourseSummary, CourseTask } from '@/types'
import { CourseGrades } from './CourseGrades'
import { CoursePosts } from './CoursePosts'
import { CourseTasks } from './CourseTasks'
import { CourseTiles } from './CourseTiles'
import { groupTasks, statusLabel, taskRows } from './taskRows'

afterEach(cleanup)

const NOW = Date.parse('2026-11-02T09:00:00Z')

const assignment = (id: number, due: string | null, extra: Partial<Assignment> = {}) =>
  ({
    id,
    course_id: 1,
    title: `Blatt ${id}`,
    url: `https://moodle.example.invalid/mod/assign/view.php?id=${id}`,
    due_at: due,
    removed_upstream: false,
    description: '',
    due_note: '',
    delivery: 'unknown',
    due_origin: 'moodle',
    ...extra,
  }) as Assignment

const task = (id: number, state: CourseTask['state'], extra: Partial<CourseTask> = {}): CourseTask => ({
  id,
  title: `Blatt ${id}`,
  url: null,
  due_at: null,
  description: '',
  delivery: 'unknown',
  removed_upstream: false,
  state,
  personal_status: null,
  submission: null,
  grade: null,
  feedback: null,
  attachments: [],
  ...extra,
})

const submitted = (status: 'none' | 'graded', extension: string | null = null) => ({
  status,
  submitted_at: null,
  extension_at: extension,
  checked_at: '2026-11-01T10:00:00Z',
})

const summary = (extra: Partial<CourseSummary> = {}): CourseSummary => ({
  course_id: 1,
  moodle_url: 'https://moodle.example.invalid/course/view.php?id=101',
  moodle_grades_url: 'https://moodle.example.invalid/grade/report/user/index.php?id=101',
  next_event: null,
  next_exam: null,
  progress: { total: 0, done: 0, open: 0, overdue: 0, past: 0 },
  assignments: [],
  course_grade: null,
  grade_items: [],
  exam_grades: [],
  grades_checked_at: null,
  posts: [],
  ...extra,
})

describe('task rows', () => {
  it('never calls a task done or overdue without a read hand-in state', () => {
    const rows = taskRows([assignment(1, '2026-11-01T10:00:00Z'), assignment(2, '2026-11-09T10:00:00Z')], null, NOW)
    expect(rows.map((row) => row.state)).toEqual(['past', 'open'])
  })

  it('uses the extension as due date and lists overdue work first', () => {
    const rows = taskRows(
      [assignment(1, '2026-11-09T10:00:00Z'), assignment(2, '2026-11-01T10:00:00Z'), assignment(3, null)],
      summary({
        assignments: [
          task(1, 'open'),
          task(2, 'overdue', { submission: submitted('none', '2026-11-01T22:00:00Z') }),
          task(3, 'done', { submission: submitted('graded') }),
        ],
      }),
      NOW,
    )
    expect(rows[1]?.due).toBe('2026-11-01T22:00:00Z')
    expect(groupTasks(rows).map((group) => [group.key, group.rows.map((row) => row.assignment.id)])).toEqual([
      ['todo', [2, 1]],
      ['done', [3]],
    ])
    expect(rows.map((row) => statusLabel(row)?.key ?? null)).toEqual([null, 'status_none', 'status_graded'])
  })
})

it('shows status, grade, attachments and the way to Moodle for each task', () => {
  const open = vi.fn()
  const rows = taskRows(
    [assignment(7, '2026-11-01T10:00:00Z')],
    summary({
      assignments: [
        task(7, 'done', {
          grade: '1,3',
          submission: submitted('graded'),
          attachments: [
            {
              resource_id: 1,
              name: 'a.pdf',
              version_id: 2,
              size: 1,
              mime_type: 'application/pdf',
              removed_upstream: false,
            },
          ],
        }),
      ],
    }),
    NOW,
  )
  render(<CourseTasks rows={rows} onOpen={open} />)
  const card = screen.getByRole('button', { name: /Blatt 7/ })
  expect(card).toHaveTextContent('Bewertet')
  expect(card).toHaveTextContent('1,3')
  expect(card).toHaveTextContent('1 Anhang')
  fireEvent.click(card)
  expect(open).toHaveBeenCalledWith(7)
  expect(screen.getByRole('link', { name: '„Blatt 7“ in Moodle öffnen' })).toHaveAttribute(
    'href',
    'https://moodle.example.invalid/mod/assign/view.php?id=7',
  )
})

it('answers the four course questions and leads to tasks and grades', () => {
  const show = vi.fn()
  const rows = taskRows([assignment(1, '2099-01-01T10:00:00Z')], null, NOW)
  render(
    <MemoryRouter>
      <CourseTiles
        summary={summary({
          course_grade: {
            id: 1,
            name: '',
            item_type: 'course',
            assignment_id: null,
            grade: '87,00',
            grade_range: '0–100',
            percentage: '87 %',
            weight: null,
            feedback: null,
            graded_at: null,
          },
        })}
        rows={rows}
        onShow={show}
      />
    </MemoryRouter>,
  )
  const facts = screen.getByRole('region', { name: 'Kurs auf einen Blick' })
  expect(within(facts).getByText('Kein Termin geplant')).toBeInTheDocument()
  expect(within(facts).getByText('Keine Prüfung eingetragen')).toBeInTheDocument()
  fireEvent.click(within(facts).getByRole('button', { name: /Offene Abgaben/ }))
  fireEvent.click(within(facts).getByRole('button', { name: /Kursnote/ }))
  expect(show.mock.calls).toEqual([['tasks'], ['grades']])
  expect(facts).toHaveTextContent('87,00')
})

it('lists gradebook lines with feedback and explains an empty gradebook', () => {
  const view = render(<CourseGrades summary={summary()} onOpenTask={vi.fn()} />)
  expect(screen.getByText('Noch keine Noten')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'In Moodle öffnen' })).toBeInTheDocument()
  const open = vi.fn()
  view.rerender(
    <CourseGrades
      summary={summary({
        assignments: [task(4, 'done')],
        grade_items: [
          {
            id: 2,
            name: 'Blatt 4',
            item_type: 'mod',
            assignment_id: 4,
            grade: '92,00',
            grade_range: '0–100',
            percentage: '92 %',
            weight: null,
            feedback: 'Gut gelöst',
            graded_at: null,
          },
        ],
        exam_grades: [{ title: 'Klausur', value: '2,0', checked_at: '2026-10-01T10:00:00Z' }],
      })}
      onOpenTask={open}
    />,
  )
  const row = screen.getByRole('row', { name: /Blatt 4/ })
  expect(row).toHaveTextContent('92,00')
  expect(row).toHaveTextContent('Gut gelöst')
  expect(screen.getByText('2,0')).toBeInTheDocument()
  fireEvent.click(within(row).getByRole('button', { name: 'Blatt 4' }))
  expect(open).toHaveBeenCalledWith(4)
})

it('filters posts by forum and unfolds long ones', () => {
  const post = (id: number, forum: string, body: string): CoursePost => ({
    id,
    title: `Beitrag ${id}`,
    body,
    url: null,
    created_at: '2026-11-01T10:00:00Z',
    forum_name: forum,
    author: 'Prof. Beispiel',
    replies: id,
  })
  render(<CoursePosts posts={[post(1, 'Ankündigungen', 'x'.repeat(400)), post(2, 'Fragen', 'kurz')]} />)
  const more = screen.getByRole('button', { name: 'Mehr anzeigen' })
  fireEvent.click(more)
  expect(screen.getByRole('button', { name: 'Weniger anzeigen' })).toHaveAttribute('aria-expanded', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Fragen' }))
  expect(screen.queryByText('Beitrag 1')).not.toBeInTheDocument()
  expect(screen.getByText('Beitrag 2')).toBeInTheDocument()
})
