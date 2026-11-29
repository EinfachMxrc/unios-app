// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { request } from '@/api'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import type { RankedSearch } from './searchModel'

interface Answer {
  path: string
  data: RankedSearch | null
  error: string
}

export interface RankedSearchState {
  data: RankedSearch | null
  error: string
  /** False while the shown list still belongs to what was typed before. */
  fresh: boolean
}

/**
 * Asks for the ranked list of the current search. The previous list stays on
 * screen until the next one arrives, so typing never makes the results flicker;
 * a late answer to an earlier search is ignored.
 */
export function useRankedSearch(path: string | null, delay: number): RankedSearchState {
  const [answer, setAnswer] = useState<Answer | null>(null)
  useEffect(() => {
    if (!path) {
      setAnswer(null)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      request<RankedSearch>(path, { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) setAnswer({ path, data, error: '' })
        })
        .catch((cause) => {
          if (!controller.signal.aborted) setAnswer({ path, data: null, error: extractApiErrorMessage(cause) })
        })
    }, delay)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [path, delay])
  if (!path) return { data: null, error: '', fresh: true }
  const fresh = answer?.path === path
  return { data: answer?.data ?? null, error: fresh ? (answer?.error ?? '') : '', fresh }
}
