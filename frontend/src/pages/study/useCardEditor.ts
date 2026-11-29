// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef, useState } from 'react'
import { request } from '@/api'
import { useBusyAction } from '@/hooks/useBusyAction'
import { useT } from '@/i18n/useT'
import { queryClient } from '@/offlineCache'
import { invalidateStudyReads } from '@/studyQueries'
import type { StudyCard } from '@/studyTypes'

type Editor = { id: number; generation: number; front: string; back: string }

export function refreshCardBrowsers() {
  // URL-scoped libraries have independent cache keys; refreshing only the
  // search captured before a pending edit would leave another scope stale.
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const [domain, path] = query.queryKey
      return domain === 'api' && typeof path === 'string' && /^\/api\/anki\/study\/cards(?:\?|$)/.test(path)
    },
  })
}

/** Inline editing of plain card texts that never discards typing done while a save is pending. */
export function useCardEditor(canWrite: boolean) {
  const { t } = useT('study')
  const { busy, error, run } = useBusyAction()
  const [editing, setEditing] = useState<number | null>(null)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const editorRef = useRef<Editor | null>(null)
  const savePending = useRef(false)

  function open(card: StudyCard) {
    if (!card.editable) return
    // A fresh object identifies this editor even when the same card is reopened.
    editorRef.current = { id: card.id, generation: 0, ...card.editable }
    setEditing(card.id)
    setFront(card.editable.front)
    setBack(card.editable.back)
  }

  function change(field: 'front' | 'back', value: string) {
    const editor = editorRef.current
    if (!editor) return
    editor[field] = value
    editor.generation += 1
    if (field === 'front') setFront(value)
    else setBack(value)
  }

  async function save() {
    const editor = editorRef.current
    if (!editor || savePending.current || busy || !canWrite) return
    const ticket = { editor, generation: editor.generation, front: editor.front, back: editor.back }
    savePending.current = true
    try {
      await run(async () => {
        await request(`/api/anki/study/cards/${editor.id}`, {
          method: 'PUT',
          body: JSON.stringify({ front: ticket.front, back: ticket.back, plain: true }),
        })
        // This endpoint has no server revision contract. Only the unchanged local
        // editor that sent this snapshot may close; later typing remains unsaved.
        if (editorRef.current === ticket.editor && ticket.editor.generation === ticket.generation) {
          editorRef.current = null
          setEditing(null)
        }
        refreshCardBrowsers()
        void invalidateStudyReads(queryClient)
      }, t('saveCardFailed'))
    } finally {
      savePending.current = false
    }
  }

  return { busy, error, editing, front, back, open, change, save }
}
