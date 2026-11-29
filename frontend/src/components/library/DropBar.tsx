// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { ArrowUp, Link2, Paperclip, UploadCloud } from 'lucide-react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { Button } from '@/components/ui/button'
import { useWritableHost } from '@/hooks/host'
import { extractApiErrorMessage } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { addLink, uploadFile, webAddress } from '@/lib/library'

type Feedback = { tone: 'pending' | 'success' | 'error'; message: string } | null

const carriesFiles = (data: DataTransfer | null) => !!data && Array.from(data.types).includes('Files')

/** Files dragged anywhere onto the page, or pasted outside a text field, are handed to `receive`. */
function usePageFiles(enabled: boolean, receive: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let depth = 0
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      depth += 1
      setDragging(true)
    }
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const over = (event: DragEvent) => {
      if (!carriesFiles(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer!.dropEffect = 'copy'
    }
    const drop = (event: DragEvent) => {
      depth = 0
      setDragging(false)
      if (!carriesFiles(event.dataTransfer)) return
      event.preventDefault()
      receive(Array.from(event.dataTransfer!.files))
    }
    const paste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (!files.length) return
      event.preventDefault()
      receive(files)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
      setDragging(false)
    }
  }, [enabled, receive])
  return dragging
}

/** The bar at the bottom of the own files: paste a link, drag files in, or choose them. */
export function DropBar() {
  const { t } = useT('library')
  const canWrite = useWritableHost()
  const input = useRef<HTMLInputElement>(null)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const running = useRef(false)

  const upload = useCallback(
    async (files: File[]) => {
      if (!files.length || running.current) return
      running.current = true
      setBusy(true)
      let added = 0
      let failure = ''
      for (const file of files) {
        setFeedback({ tone: 'pending', message: t('uploading', { name: file.name }) })
        try {
          await uploadFile(file)
          added += 1
        } catch (cause) {
          failure = t('uploadFailed', { name: file.name, reason: extractApiErrorMessage(cause) })
        }
      }
      setFeedback(
        failure ? { tone: 'error', message: failure } : { tone: 'success', message: t('uploaded', { count: added }) },
      )
      setBusy(false)
      running.current = false
    },
    [t],
  )
  const receive = useCallback((files: File[]) => void upload(files), [upload])
  const dragging = usePageFiles(canWrite, receive)

  async function submit(event: SyntheticEvent) {
    event.preventDefault()
    if (!link.trim() || running.current) return
    const url = webAddress(link)
    if (!url) {
      setFeedback({ tone: 'error', message: t('linkInvalid') })
      return
    }
    running.current = true
    setBusy(true)
    try {
      await addLink(url)
      setLink('')
      setFeedback({ tone: 'success', message: t('linkSaved') })
    } catch (cause) {
      setFeedback({ tone: 'error', message: t('linkFailed', { reason: extractApiErrorMessage(cause) }) })
    } finally {
      setBusy(false)
      running.current = false
    }
  }

  return (
    <>
      {dragging && (
        <div className="file-drop-overlay" aria-hidden="true">
          <UploadCloud size={34} strokeWidth={1.5} />
          <strong>{t('dropHint')}</strong>
        </div>
      )}
      <div className="file-drop-dock">
        {feedback && <ActionFeedback tone={feedback.tone} message={feedback.message} />}
        <form className="file-drop-bar" aria-label={t('dropLabel')} onSubmit={(event) => void submit(event)}>
          <Link2 size={16} aria-hidden="true" className="file-drop-icon" />
          <input
            type="text"
            inputMode="url"
            aria-label={t('dropPlaceholder')}
            placeholder={t('dropPlaceholder')}
            value={link}
            disabled={!canWrite}
            onChange={(event) => setLink(event.target.value)}
          />
          <Button
            type="submit"
            size="icon"
            className="file-drop-send"
            aria-label={t('dropAddLink')}
            title={t('dropAddLink')}
            disabled={!canWrite || busy || !link.trim()}
          >
            <ArrowUp size={16} />
          </Button>
          <span className="file-drop-or">{t('dropOr')}</span>
          <Button type="button" variant="outline" disabled={!canWrite || busy} onClick={() => input.current?.click()}>
            <Paperclip size={15} /> {t('dropChoose')}
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            data-testid="file-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              void upload(files)
            }}
          />
        </form>
      </div>
    </>
  )
}
