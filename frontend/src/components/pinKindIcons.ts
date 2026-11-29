// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  BookOpen,
  BrainCircuit,
  CalendarClock,
  ClipboardList,
  Code2,
  FileText,
  FolderKanban,
  GraduationCap,
  LayoutGrid,
  Link2,
  ListChecks,
  ListTodo,
  MessageCircleQuestion,
  Mic,
  NotebookPen,
  StickyNote,
  Tag,
  type LucideIcon,
} from 'lucide-react'
import type { PinKind } from '@/lib/pins'

export const PIN_KIND_ICONS: Record<PinKind, LucideIcon> = {
  course: BookOpen,
  resource: FileText,
  note: NotebookPen,
  jot: StickyNote,
  task: ListChecks,
  assignment: ClipboardList,
  deadline: CalendarClock,
  exam: GraduationCap,
  project: FolderKanban,
  topic: Tag,
  exercise: MessageCircleQuestion,
  assessment_task: ListTodo,
  assessment_attempt: BrainCircuit,
  coding_task: Code2,
  coding_attempt: Code2,
  collection: LayoutGrid,
  voice: Mic,
  clip: Link2,
}
