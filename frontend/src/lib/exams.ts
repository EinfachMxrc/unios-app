// SPDX-License-Identifier: AGPL-3.0-or-later

import { request } from '@/api'
import type { components } from '@/generated/api'

type Schema = components['schemas']
export type Exam = Schema['ExamView']
export type ExamsResponse = Schema['ExamsView']
export type ExamStatus = Exam['status']
export type ExamBlock = Schema['ExamBlockView']

export const EXAMS_PATH = '/api/exams'
export const EXAMS_ARCHIVE_PATH = '/api/exams?include_archived=true'
/** Everything an exam change can show up in. */
export const EXAM_DEPENDENTS = [
  EXAMS_PATH,
  EXAMS_ARCHIVE_PATH,
  '/api/learning/blocks',
  '/api/learning/cycles',
  '/api/grades',
  '/api/grades?include_archived=true',
] as const
export const EXAM_STATUSES: readonly ExamStatus[] = ['upcoming', 'learning', 'done']
/** How many past exams stay in sight before the older ones fold away. */
export const PAST_SHOWN = 3

export type ExamChanges = Partial<Pick<Exam, 'title' | 'exam_at' | 'course_id' | 'location' | 'status'>>

function post<T>(path: string, body: unknown, method = 'POST') {
  return request<T>(path, { method, body: JSON.stringify(body) })
}

export const createExam = (payload: ExamChanges & { id: string; title: string }) => post<Exam>(EXAMS_PATH, payload)

export const changeExam = (exam: Pick<Exam, 'id' | 'revision'>, changes: ExamChanges) =>
  post<Exam>(`${EXAMS_PATH}/${exam.id}`, { expected_revision: exam.revision, ...changes }, 'PATCH')

export const setExamArchived = (exam: Pick<Exam, 'id' | 'revision'>, archived: boolean) =>
  post<Exam>(`${EXAMS_PATH}/${exam.id}/${archived ? 'archive' : 'restore'}`, { expected_revision: exam.revision })

export const setExamDecks = (exam: Pick<Exam, 'id' | 'revision'>, decks: Exam['decks']) =>
  post<Exam>(`${EXAMS_PATH}/${exam.id}/decks`, { expected_revision: exam.revision, decks }, 'PUT')

export const planExamBlock = (examId: number, topicId: number, startsAt: string, minutes: number) =>
  post<Exam>(`${EXAMS_PATH}/${examId}/blocks`, { topic_id: topicId, starts_at: startsAt, duration_minutes: minutes })

export const removeExamBlock = (examId: number, blockId: number) =>
  post<Exam>(`${EXAMS_PATH}/${examId}/blocks/${blockId}/remove`, {})

export type Timeline = { past: Exam[]; ahead: Exam[]; undated: Exam[]; archived: Exam[] }

/** The server already sends exams by date; the timeline only splits them around today. */
export function timeline(exams: readonly Exam[], courseId: number | null = null): Timeline {
  const result: Timeline = { past: [], ahead: [], undated: [], archived: [] }
  for (const exam of exams) {
    if (courseId !== null && exam.course_id !== courseId) continue
    if (exam.archived_at) result.archived.push(exam)
    else if (exam.days_until === null) result.undated.push(exam)
    else if (exam.days_until < 0) result.past.push(exam)
    else result.ahead.push(exam)
  }
  return result
}

const SPECIFIC = '::'

/** Deck names as people read them: without the import prefix, levels separated. */
export function deckLabel(name: string): string {
  return name.replace(/^Uni::/, '').replaceAll(SPECIFIC, ' › ')
}
