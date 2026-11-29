// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n/useT'
import { JotTransferBlocked } from '@/lib/jotNoteTransfer'

const BLOCKED = {
  localDraft: 'transferLocalDraft',
  hostUnavailable: 'transferHostUnavailable',
  wrongNote: 'transferWrongNote',
  tooLong: 'transferTooLong',
} as const

/** One write per row at a time; leaving the page cancels it and failures stay readable. */
export function useJotOperation() {
  const { t } = useT('jots')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef(false)
  const mounted = useRef(true)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      abort.current?.abort()
    }
  }, [])
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return
    pending.current = true
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError(null)
    try {
      await work(controller.signal)
    } catch (cause) {
      if (mounted.current && !controller.signal.aborted)
        setError(
          cause instanceof JotTransferBlocked
            ? t(BLOCKED[cause.reason])
            : cause instanceof Error
              ? cause.message
              : t('transferFailed'),
        )
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return { busy, error, run }
}
