// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { localDate, request, useApi } from '@/api'
import { Button } from '@/components/ui/button'
import { useApiMutation } from '@/hooks/useApiMutation'
import { useWritableHost } from '@/hooks/host'
import { useT } from '@/i18n/useT'
import { EXAMS_PATH, type ExamsResponse } from '@/lib/exams'
import { GRADE_PATHS, parseGrade, parseWeight, trimNumber, type Module, type Part } from './model'

type PartChange = { title?: string; weight?: string | null; grade?: string | null }

const send = (path: string, body: unknown, method = 'POST') =>
  request<Module>(path, { method, body: JSON.stringify(body) })

/** A cell that saves itself on Enter or when focus leaves; Escape takes the typing back. */
function Cell({
  label,
  value,
  placeholder,
  parse,
  disabled,
  onSave,
}: {
  label: string
  value: string
  placeholder: string
  parse: (text: string) => string | null | undefined
  disabled: boolean
  onSave: (value: string | null) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const parsed = typed === null ? null : parse(typed)
  const invalid = typed !== null && parsed === undefined

  function commit() {
    if (typed === null || parsed === undefined) return
    const unchanged = (parsed === null ? '' : String(Number(parsed))) === (value ? String(Number(value)) : '')
    setTyped(null)
    if (!unchanged) onSave(parsed)
  }

  return (
    <input
      className="part-cell"
      inputMode="decimal"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      disabled={disabled}
      value={typed ?? (value ? trimNumber(value) : '')}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        }
        if (event.key === 'Escape') setTyped(null)
      }}
    />
  )
}

function PartRow({ part, disabled, onRemoved }: { part: Part; disabled: boolean; onRemoved: (part: Part) => void }) {
  const { t } = useT('grades')
  const save = useApiMutation(
    (change: PartChange) =>
      send(`/api/grades/components/${part.id}`, { expected_revision: part.revision, ...change }, 'PATCH'),
    { invalidate: GRADE_PATHS },
  )
  const remove = useApiMutation(
    () => send(`/api/grades/components/${part.id}/archive`, { expected_revision: part.revision }),
    { invalidate: GRADE_PATHS, onSuccess: () => onRemoved(part) },
  )
  const failure = save.error ?? remove.error
  const locked = disabled || save.pending || remove.pending
  return (
    <li className="part-row">
      <div className="part-name">
        <strong>{part.title}</strong>
        {part.exam_id !== null && (
          <Link to={`/exams#exam-${part.exam_id}`}>
            {part.exam_at
              ? localDate(part.exam_at, { day: '2-digit', month: '2-digit', year: 'numeric' })
              : t('partExamNoDate')}
          </Link>
        )}
      </div>
      <label className="part-value">
        <span aria-hidden="true">{t('partWeightShort')}</span>
        <Cell
          key={`weight-${part.revision}`}
          label={t('partWeightFor', { title: part.title })}
          value={part.weight ?? ''}
          placeholder={t('partAutoWeight', { share: trimNumber(part.share) })}
          parse={parseWeight}
          disabled={locked}
          onSave={(weight) => save.mutate({ weight })}
        />
      </label>
      <label className="part-value">
        <span aria-hidden="true">{t('partGradeShort')}</span>
        <Cell
          key={`grade-${part.revision}`}
          label={t('partGradeFor', { title: part.title })}
          value={part.grade ?? ''}
          placeholder="–"
          parse={parseGrade}
          disabled={locked}
          onSave={(grade) => save.mutate({ grade })}
        />
      </label>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('partRemove', { title: part.title })}
        disabled={locked}
        onClick={() => remove.mutate()}
      >
        <X size={14} aria-hidden="true" />
      </Button>
      {failure && (
        <p role="alert" className="grades-error">
          {failure}
        </p>
      )}
    </li>
  )
}

function AddPart({ module, disabled, onClose }: { module: Module; disabled: boolean; onClose: () => void }) {
  const { t } = useT('grades')
  const { data } = useApi<ExamsResponse>(EXAMS_PATH)
  const [title, setTitle] = useState('')
  const [weight, setWeight] = useState('')
  const [grade, setGrade] = useState('')
  const [exam, setExam] = useState('')
  const [invalid, setInvalid] = useState(false)
  const add = useApiMutation(
    (body: { title: string; weight: string | null; grade: string | null; exam_id: number | null }) =>
      send(`/api/grades/${module.id}/components`, body),
    {
      invalidate: GRADE_PATHS,
      onSuccess: () => {
        setTitle('')
        setWeight('')
        setGrade('')
        setExam('')
      },
    },
  )
  const exams = (data?.exams ?? []).filter(
    (item) => item.grade_module_id === null && (module.course_id === null || item.course_id === module.course_id),
  )
  return (
    <form
      className="part-add"
      onSubmit={(event) => {
        event.preventDefault()
        const parsedWeight = parseWeight(weight)
        const parsedGrade = parseGrade(grade)
        setInvalid(parsedWeight === undefined || parsedGrade === undefined)
        if (parsedWeight === undefined || parsedGrade === undefined) return
        add.mutate({
          title: title.trim(),
          weight: parsedWeight,
          grade: parsedGrade,
          exam_id: exam ? Number(exam) : null,
        })
      }}
    >
      {exams.length > 0 && (
        <label className="part-add-exam">
          <span>{t('partExamLabel')}</span>
          <select
            value={exam}
            onChange={(event) => {
              setExam(event.target.value)
              const picked = exams.find((item) => String(item.id) === event.target.value)
              if (picked) setTitle((current) => current || picked.title)
            }}
          >
            <option value="">{t('partNoExam')}</option>
            {exams.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="part-add-name">
        <span>{t('partNameLabel')}</span>
        <input required autoFocus maxLength={300} value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label>
        <span>{t('partWeightLabel')}</span>
        <input inputMode="decimal" value={weight} onChange={(event) => setWeight(event.target.value)} />
      </label>
      <label>
        <span>{t('partGradeLabel')}</span>
        <input inputMode="decimal" value={grade} onChange={(event) => setGrade(event.target.value)} />
      </label>
      <div className="grades-actions">
        <Button type="submit" size="sm" disabled={disabled || add.pending || !title.trim()}>
          {t('partSave')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          {t('partDone')}
        </Button>
      </div>
      {(invalid || add.error) && (
        <p role="alert" className="grades-error">
          {invalid ? t('partInvalid') : add.error}
        </p>
      )}
    </form>
  )
}

/** The graded parts of one module with their weights and grades, edited in place. */
export function Parts({ module }: { module: Module }) {
  const { t } = useT('grades')
  const canWrite = useWritableHost()
  const [adding, setAdding] = useState(false)
  const [removed, setRemoved] = useState<Part | null>(null)
  const restore = useApiMutation(
    (part: Part) => send(`/api/grades/components/${part.id}/restore`, { expected_revision: part.revision + 1 }),
    { invalidate: GRADE_PATHS, onSuccess: () => setRemoved(null) },
  )
  const parts = module.components ?? []
  const locked = !canWrite || !!module.archived_at
  return (
    <div className="parts">
      {parts.length > 0 && (
        <ul aria-label={t('partsLabel', { title: module.title })}>
          {parts.map((part) => (
            <PartRow key={part.id} part={part} disabled={locked} onRemoved={setRemoved} />
          ))}
        </ul>
      )}
      {removed && (
        <p role="status" className="part-undo">
          {t('partRemoved', { title: removed.title })}
          <Button
            size="sm"
            variant="outline"
            disabled={locked || restore.pending}
            onClick={() => restore.mutate(removed)}
          >
            {t('partUndo')}
          </Button>
        </p>
      )}
      {restore.error && (
        <p role="alert" className="grades-error">
          {restore.error}
        </p>
      )}
      {adding ? (
        <AddPart module={module} disabled={locked} onClose={() => setAdding(false)} />
      ) : (
        !module.archived_at && (
          <Button
            size="sm"
            variant="ghost"
            className="part-open"
            aria-label={t('partAddFor', { title: module.title })}
            disabled={locked}
            onClick={() => setAdding(true)}
          >
            <Plus size={13} aria-hidden="true" /> {t('partAdd')}
          </Button>
        )
      )}
    </div>
  )
}
