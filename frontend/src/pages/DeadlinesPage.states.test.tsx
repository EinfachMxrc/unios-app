// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearWorkspace } from '@/lib/workspaceState'
import { DeadlinesPage } from './DeadlinesPage'

const fixtures = vi.hoisted(() => ({
  queries: new Map<
    string,
    {
      data?: unknown
      loading?: boolean
      refreshing?: boolean
      error?: string
      refreshError?: string
      reload?: () => void
    }
  >(),
}))
vi.mock('@/api', () => ({
  activeIntlLocale: () => 'de-DE',
  localDate: (value: string) => value,
  request: vi.fn(),
  useApi: (path: string) => ({
    loading: false,
    error: null,
    updatedAt: null,
    reload: vi.fn(),
    ...fixtures.queries.get(path),
  }),
}))
vi.mock('@/i18n/useT', () => ({ useT: () => ({ t: (key: string) => key }) }))
vi.mock('@/hooks/host', () => ({ useWritableHost: () => true }))
vi.mock('@/components/Shell', () => ({
  Shell: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <main>
      {actions}
      {children}
    </main>
  ),
}))
vi.mock('@/components/State', () => ({
  Panel: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
  Empty: ({ title }: { title: string }) => <p>{title}</p>,
  Loading: () => <p role="status">loading</p>,
  Failure: ({ message, retry }: { message: string; retry?: () => void }) => (
    <div role="alert">
      {message}
      <button onClick={retry}>Retry {message}</button>
    </div>
  ),
  ListRows: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/tasks/TasksPanel', () => ({ TasksPanel: () => <p>Fixture tasks</p> }))
vi.mock('@/components/DeadlineProposalsPanel', () => ({ DeadlineProposalsPanel: () => <p>Fixture proposals</p> }))
vi.mock('@/components/AssignmentDeadline', () => ({
  AssignmentDeadline: ({ item }: { item: { title: string } }) => <p>Confirm {item.title}</p>,
}))
vi.mock('@/components/TaskPeekDrawer', () => ({
  TaskPeekDrawer: ({ target }: { target: { kind: string; id: number } }) => (
    <div role="dialog">
      {target.kind}:{target.id}
    </div>
  ),
}))

const sources = ['/api/primuss/status', '/api/public-periods', '/api/mycampus/status']
const overviewPath = '/api/deadlines/overview'
const item = (title: string, values: Record<string, unknown> = {}) => ({
  key: title,
  title,
  due_at: '2099-10-08T08:00:00Z',
  course_id: 2,
  course_name: 'Fixture course',
  assignment_id: 12,
  deadline_id: 5,
  url: null,
  status: 'not_started',
  origin: 'default',
  needs_confirmation: false,
  ...values,
})
const group = (id: string, items: unknown[]) => ({ id, total: items.length, items })
const overview = {
  groups: [
    group('overdue', []),
    group('later', [item('Fixture deadline')]),
    group('no_date', [item('Undated work', { due_at: null, assignment_id: 13, needs_confirmation: true })]),
    group('done', [item('Finished work', { status: 'submitted', assignment_id: 14 })]),
  ],
}
function view(path = '/deadlines') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/deadlines" element={<DeadlinesPage />} />
        <Route path="/calendar" element={<p>Fixture calendar</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  clearWorkspace()
  fixtures.queries.clear()
  fixtures.queries.set(overviewPath, { data: overview })
  fixtures.queries.set('/api/assignments/unresolved', { data: [{ id: 13, title: 'Undated work' }] })
})
afterEach(cleanup)

describe('the deadline list', () => {
  it('shows only filled groups, keeps finished work folded and opens the quick view from a row', () => {
    view()
    expect(screen.queryByRole('button', { name: /^overdue/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^later/ }).getAttribute('aria-expanded')).toBe('true')
    const done = screen.getByRole('button', { name: /^done/ })
    expect(done.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Finished work' })).toBeNull()
    fireEvent.click(done)
    const finished = screen.getByRole('button', { name: 'Finished work' }).closest('li')!
    expect(finished.querySelector('.deadline-row-left')!.textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Fixture deadline' }))
    expect(screen.getByRole('dialog').textContent).toBe('assignment:12')
  })
  it('offers the date confirmation directly under the undated assignment', () => {
    view()
    const row = screen.getByRole('button', { name: 'Undated work' }).closest('li')!
    expect(within(row).getByText('Confirm Undated work')).toBeTruthy()
  })
  it('keeps the first rows of a long backlog and reveals the rest on request', () => {
    const many = Array.from({ length: 25 }, (_, index) => item(`Backlog ${index}`, { assignment_id: 100 + index }))
    fixtures.queries.set(overviewPath, { data: { groups: [group('overdue', many)] } })
    view()
    expect(screen.queryByRole('button', { name: 'Backlog 24' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'showMore' }))
    expect(screen.getByRole('button', { name: 'Backlog 24' })).toBeTruthy()
  })
  it('retains cached deadlines after a refresh error and exposes a precise retry', () => {
    const retry = vi.fn()
    fixtures.queries.set(overviewPath, { data: overview, refreshError: 'Deadline refresh failed', reload: retry })
    view()
    expect(screen.getByRole('button', { name: 'Fixture deadline' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry Deadline refresh failed' }))
    expect(retry).toHaveBeenCalledOnce()
  })
})

describe('deadline navigation and independent source states', () => {
  it('does not mistake source loading for missing setup and leaves valid deadlines available', () => {
    sources.forEach((path) => fixtures.queries.set(path, { loading: true }))
    view()
    expect(screen.getAllByText('sourceLoading')).toHaveLength(3)
    expect(screen.queryByText('enrollmentNotSetUp')).toBeNull()
    expect(screen.queryByText('publicPeriodsNotSetUp')).toBeNull()
    expect(screen.queryByText('campusNotSetUp')).toBeNull()
    expect(screen.getByRole('button', { name: 'Fixture deadline' })).toBeTruthy()
  })
  it('shows source-specific failures and retries even with stale configuration and valid deadline data', () => {
    const retry = vi.fn()
    fixtures.queries.set('/api/primuss/status', {
      data: { enrollment_available: false },
      refreshError: 'Portal offline',
      reload: retry,
    })
    fixtures.queries.set('/api/public-periods', { error: 'Public offline' })
    view()
    expect(screen.queryByText('enrollmentNotSetUp')).toBeNull()
    expect(screen.queryByText('publicPeriodsNotSetUp')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry Portal offline' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Fixture deadline' })).toBeTruthy()
  })
  it('offers setup only after successful source responses prove it is missing', () => {
    fixtures.queries.set('/api/primuss/status', { data: { enrollment_available: false, session_available: false } })
    fixtures.queries.set('/api/public-periods', { data: { configured: false, periods: [] } })
    view()
    expect(screen.getByText('enrollmentNotSetUp')).toBeTruthy()
    expect(screen.getByText('publicPeriodsNotSetUp')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'setupPrimuss' }).getAttribute('href')).toBe('/setup')
    expect(screen.getByRole('link', { name: 'setupUniversity' }).getAttribute('href')).toBe('/setup')
  })
  it('remembers the chosen view during navigation', () => {
    const first = view()
    const switcher = within(screen.getByRole('group', { name: 'viewLabel' }))
    fireEvent.click(switcher.getByRole('button', { name: 'viewTasks' }))
    expect(screen.getByText('Fixture tasks')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fixture deadline' })).toBeNull()
    first.unmount()
    view()
    expect(screen.getByRole('button', { name: 'viewTasks' }).getAttribute('aria-pressed')).toBe('true')
  })
  it('honours the task deep link', () => {
    view('/deadlines#tasks')
    expect(screen.getByText('Fixture tasks')).toBeTruthy()
  })
  it('sends the former timetable link on to the calendar', () => {
    view('/deadlines#timetable')
    expect(screen.getByText('Fixture calendar')).toBeTruthy()
  })
  it('shows cached source revalidation separately from a confirmed missing setup', () => {
    fixtures.queries.set('/api/primuss/status', { data: { enrollment_available: false }, refreshing: true })
    view()
    expect(screen.getByText('sourceLoading')).toBeTruthy()
    expect(screen.queryByText('enrollmentNotSetUp')).toBeNull()
  })
})
