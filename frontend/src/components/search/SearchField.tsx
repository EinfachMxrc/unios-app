// SPDX-License-Identifier: AGPL-3.0-or-later

import type { KeyboardEvent, ReactNode, Ref } from 'react'
import { Search, X } from 'lucide-react'
import { useT } from '@/i18n/useT'
import { courseHue } from '@/lib/courseHue'
import { chipKey, type SearchChip } from './searchModel'

export function useChipLabel() {
  const { t } = useT('search')
  return (chip: SearchChip): string => {
    if (chip.type === 'course') return t('chipCourse', { name: chip.name })
    if (chip.type === 'semester') return t('chipSemester', { name: chip.name })
    if (chip.type === 'label') return `#${chip.name}`
    if (chip.type === 'questions') return t('chipQuestions')
    return t('chipBefore', { date: chip.date })
  }
}

/** One field for words and filter chips; the list it controls stays the caller's. */
export function SearchField({
  inputRef,
  label,
  placeholder,
  value,
  chips,
  list,
  onChange,
  onRemove,
  onKeyDown,
  children,
}: {
  inputRef?: Ref<HTMLInputElement>
  label: string
  placeholder: string
  value: string
  chips: SearchChip[]
  /** The list the arrow keys move through; without one this is a plain text field. */
  list?: { id: string; activeId?: string }
  onChange: (value: string) => void
  onRemove: (chip: SearchChip) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  children?: ReactNode
}) {
  const { t } = useT('search')
  const chipLabel = useChipLabel()
  return (
    <div className="search-field">
      <Search size={19} aria-hidden="true" />
      <div className="search-field-line">
        {chips.map((chip) => (
          <button
            type="button"
            key={chipKey(chip)}
            className="search-chip"
            data-type={chip.type}
            data-hue={chip.type === 'course' ? courseHue(chip.id) : undefined}
            aria-label={t('removeFilter', { name: chipLabel(chip) })}
            onClick={() => onRemove(chip)}
          >
            <span>{chipLabel(chip)}</span>
            <X size={12} aria-hidden="true" />
          </button>
        ))}
        <input
          ref={inputRef}
          type="text"
          role={list ? 'combobox' : undefined}
          aria-label={label}
          aria-expanded={list ? true : undefined}
          aria-controls={list?.id}
          aria-activedescendant={list?.activeId}
          aria-autocomplete={list ? 'list' : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={400}
          placeholder={chips.length ? '' : placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      {children}
    </div>
  )
}
