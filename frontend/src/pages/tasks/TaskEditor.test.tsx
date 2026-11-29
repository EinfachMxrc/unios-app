// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Task } from '@/lib/tasks'
import { clearWorkspace } from '@/lib/workspaceState'
import { TaskEditor } from './TaskEditor'

const mocks = vi.hoisted(() => ({
  changeTask: vi.fn(),
  request: vi.fn(),
}))
vi.mock('@/api', () => ({ request: mocks.request }))
vi.mock('@/lib/tasks', () => ({ changeTask: mocks.changeTask, TASKS_PATH: '/api/tasks' }))
vi.mock('@/hooks/useApiMutation', () => ({ extractApiErrorMessage: (cause: Error) => cause.message }))
vi.mock('@/i18n/useT', () => {
  const t = (key: string) => key
  return { useT: () => ({ t }) }
})

const task = { id: 't1', title: 'Blatt 4', notes: 'alt', revision: 3 } as Task
const title = () => screen.getByRole('textbox', { name: 'taskTitle' })
const notes = () => screen.getByRole('textbox', { name: 'taskNotes' })
const save = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'taskSave' })))

beforeEach(() => {
  clearWorkspace()
  mocks.changeTask.mockReset().mockResolvedValue(task)
  mocks.request.mockReset()
})
afterEach(cleanup)

it('sends only the edited field with the revision it was typed against', async () => {
  render(<TaskEditor task={task} disabled={false} />)
  expect((screen.getByRole('button', { name: 'taskSave' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(notes(), { target: { value: 'neu' } })
  expect(screen.getByText('taskUnsaved')).toBeTruthy()
  await save()
  expect(mocks.changeTask).toHaveBeenCalledWith({ id: 't1', revision: 3 }, { notes: 'neu' })
  expect(screen.getByText('taskSaved')).toBeTruthy()
})

it('bases text typed during a save on what was just saved', async () => {
  let finish!: (saved: Task) => void
  mocks.changeTask.mockReturnValueOnce(new Promise<Task>((resolve) => (finish = resolve)))
  const view = render(<TaskEditor task={task} disabled={false} />)
  fireEvent.change(notes(), { target: { value: 'erst' } })
  await save()
  fireEvent.change(notes(), { target: { value: 'erst und dann' } })
  const saved = { ...task, notes: 'erst', revision: 4 }
  await act(async () => finish(saved))
  view.rerender(<TaskEditor task={saved} disabled={false} />)
  await save()
  expect(mocks.changeTask.mock.lastCall).toEqual([{ id: 't1', revision: 4 }, { notes: 'erst und dann' }])
})

it('keeps unsaved text when the page is left and opened again', () => {
  const view = render(<TaskEditor task={task} disabled={false} />)
  fireEvent.change(title(), { target: { value: 'Blatt 5' } })
  view.unmount()
  render(<TaskEditor task={task} disabled={false} />)
  expect((title() as HTMLInputElement).value).toBe('Blatt 5')
  fireEvent.click(screen.getByRole('button', { name: 'taskDiscard' }))
  expect((title() as HTMLInputElement).value).toBe('Blatt 4')
})

it('does not count a status change elsewhere as a conflict', async () => {
  const view = render(<TaskEditor task={task} disabled={false} />)
  fireEvent.change(title(), { target: { value: 'Blatt 5' } })
  view.rerender(<TaskEditor task={{ ...task, revision: 4, status: 'done' }} disabled={false} />)
  await save()
  expect(mocks.changeTask).toHaveBeenCalledWith({ id: 't1', revision: 4 }, { title: 'Blatt 5' })
})

it('keeps the text after a conflict and saves it against the newer revision on the next try', async () => {
  mocks.changeTask.mockRejectedValueOnce(new Error('geändert'))
  mocks.request.mockResolvedValue({ ...task, title: 'Fremd', revision: 8 })
  const view = render(<TaskEditor task={task} disabled={false} />)
  fireEvent.change(notes(), { target: { value: 'meins' } })
  view.rerender(<TaskEditor task={{ ...task, title: 'Fremd', revision: 8 }} disabled={false} />)
  await save()
  expect(screen.getByRole('alert').textContent).toContain('saveAgain')
  expect((notes() as HTMLTextAreaElement).value).toBe('meins')
  await save()
  expect(mocks.changeTask.mock.lastCall?.[0]).toEqual({ id: 't1', revision: 8 })
})
