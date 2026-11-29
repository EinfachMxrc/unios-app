// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Pin } from 'lucide-react'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { setPinned, usePins, type PinKind } from '@/lib/pins'
import './PinButton.css'

/**
 * Pins or unpins one entry. In lists of many entries pass `title`, so the
 * button's name says which one it means.
 */
export function PinButton({
  kind,
  id,
  title,
  showLabel = false,
  className = '',
}: {
  kind: PinKind
  id: string | number
  title?: string
  showLabel?: boolean
  className?: string
}) {
  const { t } = useT('pins')
  const canWrite = useWritableHost()
  const { data } = usePins()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const pinned = !!data?.pins.some((item) => item.kind === kind && item.id === String(id))
  const label = title ? t(pinned ? 'unpinNamed' : 'pinNamed', { title }) : t(pinned ? 'unpinAction' : 'pinAction')

  async function toggle() {
    setBusy(true)
    setFailure('')
    try {
      await setPinned(kind, String(id), !pinned)
    } catch (cause) {
      setFailure(t('failed', { reason: extractApiErrorMessage(cause) }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={`pin-button ${showLabel ? 'pin-button-labelled' : ''} ${className}`}
        data-pinned={pinned || undefined}
        aria-label={label}
        title={label}
        disabled={!canWrite || busy || !data}
        onClick={() => void toggle()}
      >
        <Pin size={15} aria-hidden="true" />
        {showLabel && <span>{t(pinned ? 'pinnedState' : 'pinAction')}</span>}
      </button>
      {failure && (
        <span role="alert" className="pin-button-failure">
          {failure}
        </span>
      )}
    </>
  )
}
