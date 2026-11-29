// SPDX-License-Identifier: AGPL-3.0-or-later

import { useSyncExternalStore } from 'react'

export type RailSectionName = 'properties' | 'links'
type Stored = { open?: boolean; closed: RailSectionName[] }

export const RAIL_STORAGE_KEY = 'unios-entry-rail-v1'
/** Below this width the rail would squeeze the page, so it starts collapsed. */
const ROOMY = '(min-width: 1360px)'
const listeners = new Set<() => void>()
let memory: Stored | null = null

function read(): Stored {
  if (memory) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(RAIL_STORAGE_KEY) ?? 'null') as Partial<Stored> | null
    memory = {
      open: typeof saved?.open === 'boolean' ? saved.open : undefined,
      closed: Array.isArray(saved?.closed)
        ? saved.closed.filter((name): name is RailSectionName => name === 'properties' || name === 'links')
        : [],
    }
  } catch {
    memory = { closed: [] }
  }
  return memory
}

function write(next: Stored) {
  memory = next
  try {
    localStorage.setItem(RAIL_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* The choice then lasts for this window. */
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const external = (event: StorageEvent) => {
    if (event.key !== RAIL_STORAGE_KEY) return
    memory = null
    listener()
  }
  window.addEventListener('storage', external)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', external)
  }
}

/** For tests: forget what this window remembered. */
export function resetRailState() {
  memory = null
}

/** `preferOpen` starts open at every width, for pages whose properties are the point. */
export function useRailState(preferOpen = false) {
  const state = useSyncExternalStore(subscribe, read)
  return {
    open: state.open ?? (preferOpen || (window.matchMedia?.(ROOMY).matches ?? true)),
    closed: state.closed,
    setOpen: (open: boolean) => write({ ...read(), open }),
    setSection: (name: RailSectionName, open: boolean) => {
      const rest = read().closed.filter((item) => item !== name)
      write({ ...read(), closed: open ? rest : [...rest, name] })
    },
  }
}
