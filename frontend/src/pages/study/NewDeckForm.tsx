// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '@/i18n/useT'
import { request, useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBusyAction } from '@/hooks/useBusyAction'
import { queryClient } from '@/offlineCache'
import { invalidateStudyReads } from '@/studyQueries'
import type { components } from '@/generated/api'
import type { CoursesResponse } from '@/types'
import { deckHref } from './deckModel'

const deckSegment = (value: string) => value.replaceAll('"', '').replaceAll('::', ' ').trim()

/** Name a deck, optionally file it under a course, and go straight to writing. */
export function NewDeckForm({ onCancel }: { onCancel: () => void }) {
  const { t } = useT('study')
  const navigate = useNavigate()
  const { data: courses } = useApi<CoursesResponse>('/api/courses')
  const [name, setName] = useState('')
  const [courseId, setCourseId] = useState('')
  const { busy, error, run } = useBusyAction()
  const active = courses?.courses.filter((course) => course.is_active !== false) ?? []

  async function create(event: FormEvent) {
    event.preventDefault()
    const leaf = name.trim()
    if (!leaf || busy) return
    const course = active.find((item) => String(item.id) === courseId)
    // `Uni::<course>` is how UniOS files course cards, so the deck finds its course and exam.
    const path = course ? `Uni::${deckSegment(course.name)}::${leaf}` : leaf
    await run(async () => {
      const deck = await request<components['schemas']['NewDeck']>('/api/anki/study/decks', {
        method: 'POST',
        body: JSON.stringify({ name: path }),
      })
      await invalidateStudyReads(queryClient)
      navigate(`${deckHref(deck.name)}?write=1`)
    }, t('newDeckFailed'))
  }

  return (
    <form
      className="new-deck-form"
      onSubmit={(event) => void create(event)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
      }}
      aria-label={t('newDeck')}
    >
      <label>
        {t('newDeckName')}
        <Input
          autoFocus
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('newDeckPlaceholder')}
        />
      </label>
      <label>
        {t('newDeckCourse')}
        <select className="native-select" value={courseId} onChange={(event) => setCourseId(event.target.value)}>
          <option value="">{t('newDeckNoCourse')}</option>
          {active.map((course) => (
            <option key={course.id} value={course.id}>
              {course.display_name || course.name}
            </option>
          ))}
        </select>
      </label>
      <div className="new-deck-actions">
        <Button type="submit" disabled={!name.trim() || busy}>
          {t('newDeckCreate')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
