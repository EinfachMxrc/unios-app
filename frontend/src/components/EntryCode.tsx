// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useT } from '@/i18n/useT'
import './EntryCode.css'

const COPIED_MS = 1800

/** The short identifier of an entry (NOT-12, JOT-3). A click copies it for search and links. */
export function EntryCode({ code }: { code: string }) {
  const { t } = useT('notes')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Without clipboard access the code stays visible and selectable.
    }
  }
  return (
    <button
      type="button"
      className="entry-code"
      aria-label={t('codes.copy', { code })}
      title={t('codes.copy', { code })}
      onClick={() => void copy()}
    >
      <span>{code}</span>
      {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
      <span className="sr-only" aria-live="polite">
        {copied ? t('codes.copied') : ''}
      </span>
    </button>
  )
}
