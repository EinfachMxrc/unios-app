// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { STATUSES, type TaskStatus } from '@/lib/tasks'

/** How far the pointer travels before a press becomes a drag. */
const DRAG_DISTANCE = 6

export type DropTarget = { status: TaskStatus; beforeId: string | null }
export type BoardDrag = {
  id: string
  /** Top left corner of the lifted card. */
  x: number
  y: number
  width: number
  target: DropTarget | null
}

function targetAt(x: number, y: number, dragged: string): DropTarget | null {
  const column = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-column]')
  const status = STATUSES.find((value) => value === column?.dataset.column)
  if (!column || !status) return null
  const before = [...column.querySelectorAll<HTMLElement>('[data-card]')].find((card) => {
    if (card.dataset.card === dragged) return false
    const box = card.getBoundingClientRect()
    return y < box.top + box.height / 2
  })
  return { status, beforeId: before?.dataset.card ?? null }
}

/**
 * Dragging with pointer events: it works with mouse, pen and touch, and in the
 * desktop window, where the browser's own drag and drop does not arrive.
 */
export function useBoardDrag(onDrop: (id: string, target: DropTarget) => void) {
  const [drag, setDrag] = useState<BoardDrag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const drop = useRef(onDrop)
  useEffect(() => {
    drop.current = onDrop
  }, [onDrop])
  useEffect(() => () => stop.current?.(), [])

  const start = useCallback((event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest('select')) return
    // A finger on the card scrolls the page; only the grip lifts it.
    if (event.pointerType === 'touch' && !event.target.closest('.task-grip')) return
    const box = event.currentTarget.getBoundingClientRect()
    const origin = { x: event.clientX, y: event.clientY }
    const offset = { x: origin.x - box.left, y: origin.y - box.top }
    const pointer = event.pointerId
    let active: BoardDrag | null = null

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      if (!active && Math.hypot(next.clientX - origin.x, next.clientY - origin.y) < DRAG_DISTANCE) return
      next.preventDefault()
      active = {
        id,
        x: next.clientX - offset.x,
        y: next.clientY - offset.y,
        width: box.width,
        target: targetAt(next.clientX, next.clientY, id),
      }
      setDrag(active)
    }
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape, true)
      stop.current = null
      if (!active) return
      setDrag(null)
      // The release would otherwise count as a click on the card and open it.
      const swallow = (click: MouseEvent) => {
        click.preventDefault()
        click.stopPropagation()
      }
      window.addEventListener('click', swallow, true)
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 0)
      if (commit && active.target) drop.current(id, active.target)
    }
    const up = (next: PointerEvent) => next.pointerId === pointer && finish(true)
    const cancel = (next: PointerEvent) => next.pointerId === pointer && finish(false)
    const escape = (next: KeyboardEvent) => {
      if (next.key !== 'Escape' || !active) return
      next.preventDefault()
      next.stopPropagation()
      finish(false)
    }
    stop.current?.()
    stop.current = () => finish(false)
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape, true)
  }, [])

  return { drag, start }
}
