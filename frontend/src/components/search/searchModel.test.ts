// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import {
  nameMatch,
  pendingFilter,
  readPageParams,
  resolveName,
  resultsPageParams,
  searchPath,
  suggestChips,
  takeFilters,
  type FilterSources,
} from './searchModel'

const sources: FilterSources = {
  courses: [
    { id: 1, name: 'Programmieren 1', aliases: ['PROG1'] },
    { id: 2, name: 'Programmieren 2' },
    { id: 3, name: 'Übung Mathematik' },
  ],
  semesters: [{ id: 7, name: 'WiSe 26/27' }],
}

describe('filter words', () => {
  it('turns finished words into chips and keeps the rest as text', () => {
    const taken = takeFilters({ text: 'rekursion in:"Programmieren 1" #Klausur baum ', chips: [] }, sources)
    expect(taken.text).toBe('rekursion baum ')
    expect(taken.chips).toEqual([
      { type: 'course', id: 1, name: 'Programmieren 1' },
      { type: 'label', name: 'Klausur' },
    ])
  })

  it('leaves a word that is still being typed alone', () => {
    expect(takeFilters({ text: 'in:Math', chips: [] }, sources)).toMatchObject({ text: 'in:Math', chips: [] })
    expect(takeFilters({ text: '#klau', chips: [] }, sources).chips).toEqual([])
  })

  it('keeps an ambiguous or unknown course as text instead of guessing', () => {
    for (const text of ['in:Programmieren ', 'in:Biologie ', 'before:bald ', 'type:geheim ']) {
      expect(takeFilters({ text, chips: [] }, sources)).toMatchObject({ text, chips: [] })
    }
  })

  it('reads short names, umlaut spellings and the earlier operators', () => {
    expect(takeFilters({ text: 'course:prog1 ', chips: [] }, sources).chips).toEqual([
      { type: 'course', id: 1, name: 'Programmieren 1' },
    ])
    expect(takeFilters({ text: 'in:uebung ', chips: [] }, sources).chips[0]).toMatchObject({ id: 3 })
    const taken = takeFilters({ text: 'semester:7 type:note has:question before:2027-02-01 ', chips: [] }, sources)
    expect(taken.group).toBe('notes')
    expect(taken.chips.map((chip) => chip.type)).toEqual(['semester', 'questions', 'before'])
    expect(taken.text).toBe('')
  })

  it('replaces a second course but collects labels once each', () => {
    const first = takeFilters({ text: 'in:Mathematik #a ', chips: [] }, sources)
    const second = takeFilters({ text: 'in:prog1 #A #b ', chips: first.chips }, sources)
    expect(second.chips).toEqual([
      { type: 'course', id: 1, name: 'Programmieren 1' },
      { type: 'label', name: 'A' },
      { type: 'label', name: 'b' },
    ])
  })

  it('suggests names for the word being typed', () => {
    const pending = pendingFilter('baum in:Progr')!
    expect(pending).toEqual({ kind: 'course', partial: 'Progr', before: 'baum ' })
    expect(suggestChips(pending, sources, []).map((chip) => 'name' in chip && chip.name)).toEqual([
      'Programmieren 1',
      'Programmieren 2',
    ])
    expect(suggestChips(pendingFilter('#kl')!, sources, ['klausur', 'offen'])).toEqual([
      { type: 'label', name: 'klausur' },
    ])
    expect(pendingFilter('baum in:Mathe ')).toBeNull()
    expect(pendingFilter('C#')).toBeNull()
  })

  it('resolves only one clear course', () => {
    expect(resolveName(sources.courses, 'programmieren 2')?.id).toBe(2)
    expect(resolveName(sources.courses, 'programmieren')).toBeNull()
    expect(resolveName(sources.courses, '')).toBeNull()
  })
})

describe('addresses', () => {
  it('builds the server request and nothing for an empty search', () => {
    expect(searchPath({ text: '  ', chips: [] })).toBeNull()
    const path = searchPath({
      text: ' rekursion ',
      chips: [
        { type: 'course', id: 1, name: 'x' },
        { type: 'label', name: 'a' },
        { type: 'label', name: 'b' },
        { type: 'questions' },
      ],
      group: 'material',
      titlesOnly: true,
      exclude: ['mail'],
      limit: 40,
    })
    expect(path).toBe(
      '/api/search/ranked?q=rekursion&group=material&course_id=1&label=a&label=b&questions=true&titles_only=true&exclude=mail&limit=40',
    )
  })

  it('round-trips the results page address', () => {
    const search = {
      text: 'baum',
      chips: [
        { type: 'course' as const, id: 3, name: 'Übung Mathematik' },
        { type: 'before' as const, date: '2027-02-01' },
      ],
      group: 'notes' as const,
    }
    expect(readPageParams(resultsPageParams(search), sources)).toEqual(search)
  })

  it('understands links written for the earlier search page', () => {
    const read = readPageParams(new URLSearchParams('q=baum&course_id=2&semester_id=7&type=annotation'), sources)
    expect(read.text).toBe('baum')
    expect(read.group).toBe('material')
    expect(read.chips.map((chip) => chip.type)).toEqual(['course', 'semester'])
    const operators = readPageParams(new URLSearchParams({ q: 'baum course:"Programmieren 1"' }), sources)
    expect(operators.text).toBe('baum')
    expect(operators.chips).toEqual([{ type: 'course', id: 1, name: 'Programmieren 1' }])
  })
})

describe('name matching', () => {
  it('prefers the whole name, then a beginning, then any occurrence', () => {
    expect(nameMatch('Notizen', 'notizen')).toBe(3)
    expect(nameMatch('Noten und ECTS', 'ects')).toBe(2)
    expect(nameMatch('Schnellnotizen', 'notiz')).toBe(1)
    expect(nameMatch('Übungen', 'uebu')).toBe(2)
    expect(nameMatch('Kurse', 'mensa')).toBe(0)
  })
})
