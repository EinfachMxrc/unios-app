// SPDX-License-Identifier: AGPL-3.0-or-later
import { Award, Circle, CircleCheck, CircleDot } from 'lucide-react'
import type { components } from '@/generated/api'

export type Progress = components['schemas']['ProgressView']
export type ProgressStatus = Progress['status']

export const PROGRESS_STATUSES: ProgressStatus[] = ['not_started', 'in_progress', 'submitted', 'graded']

export const PROGRESS_ICONS = {
  not_started: Circle,
  in_progress: CircleDot,
  submitted: CircleCheck,
  graded: Award,
} as const

export const progressPath = (assignmentId: number) => `/api/assignments/${assignmentId}/progress`

/** Every read that shows or filters by the hand-in status. */
export const progressDependents = (assignmentId: number, courseId?: number | null): string[] => [
  '/api/overview',
  '/api/deadlines/overview',
  '/api/course-overview',
  '/api/projects',
  `/api/metadata/assignment/${assignmentId}`,
  `/api/peek/assignments/${assignmentId}`,
  ...(courseId ? [`/api/courses/${courseId}`] : []),
]
