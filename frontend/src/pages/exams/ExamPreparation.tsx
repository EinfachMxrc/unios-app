// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Layers, Play, Trash2, X } from 'lucide-react'
import { localDate, request, useApi } from '@/api'
import { EntityProperties } from '@/components/EntityProperties'
import { LinkedItems } from '@/components/LinkedItems'
import { Button } from '@/components/ui/button'
import type { components } from '@/generated/api'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useT } from '@/i18n/useT'
import { calendarInputInstant } from '@/lib/calendarEditing'
import {
  deckLabel,
  EXAM_DEPENDENTS,
  planExamBlock,
  removeExamBlock,
  setExamDecks,
  type Exam,
  type ExamBlock,
} from '@/lib/exams'
import { focusPath } from '@/lib/learningFocus'
import { ProofImageButton } from '../grades/ProofImageButton'
import { useRegistrationName } from './registration'

type Stats = components['schemas']['StudyStatsResponse']
type Deck = components['schemas']['StudyDeck']
type Topic = components['schemas']['TopicStatus']

const BLOCK_MINUTES = 45
const waiting = (deck: Deck) => deck.counts.new + deck.counts.learning + deck.counts.review

function Decks({ exam, disabled }: { exam: Exam; disabled: boolean }) {
  const { t } = useT('exams')
  const { data, error } = useApi<Stats>('/api/anki/study/stats')
  const save = useApiMutation((decks: Exam['decks']) => setExamDecks(exam, decks), { invalidate: EXAM_DEPENDENTS })
  const live = new Map(data?.decks.map((deck) => [deck.deck_id, deck]))
  const choices = (data?.decks ?? []).filter((deck) => !exam.decks.some((item) => item.deck_id === deck.deck_id))
  return (
    <section className="exam-prep-section">
      <h4>{t('decksHeading')}</h4>
      {save.error && (
        <p role="alert" className="exam-error">
          {t('failed', { reason: save.error })}
        </p>
      )}
      {!exam.decks.length && <p className="exam-hint">{t('noDecks')}</p>}
      <ul className="exam-rows">
        {exam.decks.map((link) => {
          const deck = live.get(link.deck_id)
          const name = deck?.name ?? link.name
          const label = deckLabel(name)
          return (
            <li key={link.deck_id}>
              <Layers size={14} aria-hidden="true" />
              <div>
                <strong>{label}</strong>
                <span>
                  {deck
                    ? waiting(deck) > 0
                      ? t('deckToStudy', { count: waiting(deck) })
                      : t('deckDone')
                    : data
                      ? t('deckGone')
                      : ''}
                </span>
              </div>
              {deck && waiting(deck) > 0 && (
                <Button size="sm" variant="outline" asChild>
                  <Link
                    to={`/study/session/${encodeURIComponent(name)}`}
                    aria-label={t('deckStudyFor', { name: label })}
                  >
                    <Play size={13} aria-hidden="true" /> {t('deckStudy')}
                  </Link>
                </Button>
              )}
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('deckRemove', { name: label })}
                disabled={disabled || save.pending}
                onClick={() => save.mutate(exam.decks.filter((item) => item.deck_id !== link.deck_id))}
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </li>
          )
        })}
      </ul>
      {error && !data ? (
        <p className="exam-hint">{t('decksUnavailable')}</p>
      ) : (
        choices.length > 0 && (
          <label className="exam-field">
            <span>{t('deckAddLabel')}</span>
            <select
              value=""
              disabled={disabled || save.pending}
              onChange={(event) => {
                const deck = choices.find((item) => String(item.deck_id) === event.target.value)
                if (deck) save.mutate([...exam.decks, { deck_id: deck.deck_id, name: deck.name }])
              }}
            >
              <option value="">{t('deckAddPlaceholder')}</option>
              {choices.map((deck) => (
                <option key={deck.deck_id} value={deck.deck_id}>
                  {deckLabel(deck.name)}
                </option>
              ))}
            </select>
          </label>
        )
      )}
    </section>
  )
}

function BlockRow({ exam, block, disabled }: { exam: Exam; block: ExamBlock; disabled: boolean }) {
  const { t } = useT('exams')
  const accept = useApiMutation(() => request(`/api/learning/blocks/${block.id}/accept`, { method: 'POST' }), {
    invalidate: EXAM_DEPENDENTS,
  })
  const remove = useApiMutation(() => removeExamBlock(exam.id, block.id), { invalidate: EXAM_DEPENDENTS })
  const failure = accept.error ?? remove.error
  return (
    <li>
      <div>
        <strong>{block.topic}</strong>
        <span>
          {localDate(block.starts_at)} · {t('blockMinutes', { minutes: block.duration_minutes })}
          {block.status === 'proposed' && <em className="exam-tag">{t('blockProposed')}</em>}
        </span>
        {failure && (
          <span role="alert" className="exam-error">
            {t('failed', { reason: failure })}
          </span>
        )}
      </div>
      {block.status === 'proposed' ? (
        <Button
          size="sm"
          variant="outline"
          aria-label={t('blockAcceptFor', { topic: block.topic })}
          disabled={disabled || accept.pending}
          onClick={() => accept.mutate()}
        >
          {t('blockAccept')}
        </Button>
      ) : (
        <Button size="sm" variant="outline" asChild>
          <Link to={focusPath({ kind: 'block', id: block.id })} aria-label={t('blockStartFor', { topic: block.topic })}>
            <Play size={13} aria-hidden="true" /> {t('blockStart')}
          </Link>
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('blockRemove', { topic: block.topic })}
        disabled={disabled || remove.pending}
        onClick={() => remove.mutate()}
      >
        <Trash2 size={14} aria-hidden="true" />
      </Button>
    </li>
  )
}

function PlanBlock({ exam, disabled }: { exam: Exam; disabled: boolean }) {
  const { t } = useT('exams')
  const { data } = useApi<Topic[]>('/api/learning/topics')
  const [topic, setTopic] = useState('')
  const [start, setStart] = useState('')
  const [minutes, setMinutes] = useState(String(BLOCK_MINUTES))
  const [invalid, setInvalid] = useState(false)
  const plan = useApiMutation(
    (values: { topic: number; start: string; minutes: number }) =>
      planExamBlock(exam.id, values.topic, values.start, values.minutes),
    {
      invalidate: EXAM_DEPENDENTS,
      onSuccess: () => {
        setTopic('')
        setStart('')
      },
    },
  )
  const topics = (data ?? []).filter((item) => item.course_id === exam.course_id)
  if (data && !topics.length) return <p className="exam-hint">{t('blockNeedsTopic')}</p>
  return (
    <form
      className="exam-block-form"
      onSubmit={(event) => {
        event.preventDefault()
        const moment = calendarInputInstant(start)
        setInvalid(!moment)
        if (moment) plan.mutate({ topic: Number(topic), start: moment, minutes: Number(minutes) })
      }}
    >
      <label className="exam-field">
        <span>{t('blockTopicLabel')}</span>
        <select required value={topic} onChange={(event) => setTopic(event.target.value)}>
          <option value="">{t('blockTopicPlaceholder')}</option>
          {topics.map((item) => (
            <option key={item.topic_id} value={item.topic_id}>
              {item.topic}
            </option>
          ))}
        </select>
      </label>
      <label className="exam-field">
        <span>{t('blockStartLabel')}</span>
        <input type="datetime-local" required value={start} onChange={(event) => setStart(event.target.value)} />
      </label>
      <label className="exam-field exam-field-short">
        <span>{t('blockDurationLabel')}</span>
        <input
          type="number"
          required
          min={15}
          max={480}
          step={5}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
        />
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={disabled || plan.pending}>
        {t('blockAdd')}
      </Button>
      {(invalid || plan.error) && (
        <p role="alert" className="exam-error">
          {invalid ? t('blockInvalidTime') : t('failed', { reason: plan.error ?? '' })}
        </p>
      )}
    </form>
  )
}

/** Everything that prepares one exam: decks, study blocks, registration proof and links. */
export function ExamPreparation({ exam, disabled }: { exam: Exam; disabled: boolean }) {
  const { t } = useT('exams')
  const registrationName = useRegistrationName()
  const open = exam.status !== 'done' && !exam.is_past
  const date = exam.exam_at ? localDate(exam.exam_at) : t('noDate')
  return (
    <div className="exam-prep">
      <Decks exam={exam} disabled={disabled} />
      <section className="exam-prep-section">
        <h4>{t('blocksHeading')}</h4>
        {!exam.blocks.length && <p className="exam-hint">{t('noBlocks')}</p>}
        <ul className="exam-rows">
          {exam.blocks.map((block) => (
            <BlockRow key={block.id} exam={exam} block={block} disabled={disabled} />
          ))}
        </ul>
        {!open ? (
          <p className="exam-hint">{t('blockNeedsOpen')}</p>
        ) : exam.course_id === null ? (
          <p className="exam-hint">{t('blockNeedsCourse')}</p>
        ) : (
          <PlanBlock exam={exam} disabled={disabled} />
        )}
      </section>
      {exam.registration && (
        <section className="exam-prep-section">
          <h4>{t('registrationHeading')}</h4>
          <p className="exam-hint">
            {t('registrationChecked', {
              status: registrationName(exam.registration.status),
              date: localDate(exam.registration.checked_at),
            })}
          </p>
          {exam.registration.proof_id && (
            <ProofImageButton
              proofId={exam.registration.proof_id}
              label={t('proofLink')}
              takenAt={localDate(exam.registration.checked_at)}
            />
          )}
        </section>
      )}
      <section className="exam-prep-section">
        <EntityProperties
          title={t('moreHeading')}
          rows={[
            { label: t('propertyDate'), value: date },
            { label: t('propertyCourse'), value: exam.course_name ?? t('noCourse') },
            { label: t('propertyLocation'), value: exam.location },
            {
              label: t('propertySource'),
              value:
                exam.source === 'manual'
                  ? t('sourceManual')
                  : exam.source === 'primuss'
                    ? t('sourcePrimuss')
                    : t('sourceImported'),
            },
          ]}
          metadata={{ kind: 'exam', id: String(exam.id) }}
          activity={{ kind: 'exam', id: String(exam.id) }}
        >
          <LinkedItems kind="exam" id={String(exam.id)} />
        </EntityProperties>
      </section>
    </div>
  )
}
