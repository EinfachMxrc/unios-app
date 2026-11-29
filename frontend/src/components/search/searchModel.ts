// SPDX-License-Identifier: AGPL-3.0-or-later

/*
 * What a search is made of: the typed words, filter chips and a type tab.
 * The palette and the results page share this, so both read "in:Kurs" and
 * "#label" the same way and ask the server the same question.
 */
import type { components } from '@/generated/api'

export type SearchHit = components['schemas']['RankedHitView']
export type RankedSearch = components['schemas']['RankedSearchView']
export type SearchGroup = SearchHit['group']
export type HitKind = SearchHit['kind']

export const SEARCH_GROUPS: readonly SearchGroup[] = [
  'notes',
  'material',
  'tasks',
  'dates',
  'cards',
  'courses',
  'other',
]

export const KIND_GROUP: Record<HitKind, SearchGroup> = {
  note: 'notes',
  course_note: 'notes',
  jot: 'notes',
  document: 'material',
  annotation: 'material',
  clip: 'material',
  task: 'tasks',
  assignment: 'tasks',
  event: 'dates',
  deadline: 'dates',
  exam: 'dates',
  card: 'cards',
  course: 'courses',
  announcement: 'other',
  project: 'other',
  exercise: 'other',
  coding_task: 'other',
  assessment_task: 'other',
  mail: 'other',
}

/** A screen that shows entries of each kind; hidden areas take their hits with them. */
export const KIND_PATH: Record<HitKind, string> = {
  course: '/courses/1',
  course_note: '/courses/1',
  assignment: '/courses/1',
  announcement: '/courses/1',
  document: '/material/1',
  annotation: '/material/1',
  note: '/notes',
  jot: '/jots',
  clip: '/inbox',
  task: '/deadlines',
  event: '/deadlines',
  deadline: '/deadlines',
  exam: '/deadlines',
  card: '/study/cards',
  project: '/projects/1',
  exercise: '/exercises',
  coding_task: '/coding',
  assessment_task: '/assessment',
  mail: '/mail',
}

export type SearchChip =
  | { type: 'course'; id: number; name: string }
  | { type: 'semester'; id: number; name: string }
  | { type: 'label'; name: string }
  | { type: 'questions' }
  | { type: 'before'; date: string }

export interface NamedEntry {
  id: number
  name: string
  /** Further names that also find the entry, such as a course's short name. */
  aliases?: string[]
}

export interface FilterSources {
  courses: NamedEntry[]
  semesters: NamedEntry[]
}

export interface SearchInput {
  text: string
  chips: SearchChip[]
}

export const chipKey = (chip: SearchChip): string =>
  chip.type === 'label' ? `label:${chip.name.toLocaleLowerCase()}` : chip.type

/** One chip per filter; only labels add up. */
export function withChip(chips: SearchChip[], chip: SearchChip): SearchChip[] {
  return [...chips.filter((item) => chipKey(item) !== chipKey(chip)), chip]
}

/** Case, umlauts and accents never matter when names are compared. */
export function foldName(value: string): string {
  return value
    .toLocaleLowerCase('de-DE')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
}

const namesOf = (entry: NamedEntry) => [entry.name, ...(entry.aliases ?? [])].map(foldName)

/** The one entry a typed name means: an exact name, else the only one containing it. */
export function resolveName(entries: NamedEntry[], typed: string): NamedEntry | null {
  const wanted = foldName(typed.trim())
  if (!wanted) return null
  const exact = entries.filter((entry) => namesOf(entry).includes(wanted))
  if (exact.length === 1) return exact[0]
  const partial = entries.filter((entry) => namesOf(entry).some((name) => name.includes(wanted)))
  return partial.length === 1 ? partial[0] : null
}

const TYPE_GROUPS: Record<string, SearchGroup> = {
  note: 'notes',
  course_note: 'notes',
  jot: 'notes',
  document: 'material',
  material: 'material',
  resource: 'material',
  annotation: 'material',
  question: 'material',
  clip: 'material',
  task: 'tasks',
  assignment: 'tasks',
  event: 'dates',
  deadline: 'dates',
  exam: 'dates',
  card: 'cards',
  course: 'courses',
  announcement: 'other',
  project: 'other',
  mail: 'other',
}

// A filter word ends at a space or a closing quote.
const FINISHED = /(^|\s)((?:in|course|semester|type|has|before):(?:"[^"]*"|[^\s"]+)|#[\p{L}\p{N}_-]{1,40})(?=\s|$)/giu

interface Taken {
  chip?: SearchChip
  group?: SearchGroup
}

function readFilter(word: string, sources: FilterSources): Taken | null {
  if (word.startsWith('#')) return { chip: { type: 'label', name: word.slice(1) } }
  const separator = word.indexOf(':')
  const key = word.slice(0, separator).toLocaleLowerCase()
  const value = word.slice(separator + 1).replace(/^"|"$/g, '')
  if (key === 'in' || key === 'course') {
    const course = resolveName(sources.courses, value)
    return course ? { chip: { type: 'course', id: course.id, name: course.name } } : null
  }
  if (key === 'semester') {
    const semester =
      sources.semesters.find((item) => String(item.id) === value) ?? resolveName(sources.semesters, value)
    return semester ? { chip: { type: 'semester', id: semester.id, name: semester.name } } : null
  }
  if (key === 'type') {
    const group = TYPE_GROUPS[value.toLocaleLowerCase()]
    if (!group) return null
    return value.toLocaleLowerCase() === 'question' ? { group, chip: { type: 'questions' } } : { group }
  }
  if (key === 'has') return value.toLocaleLowerCase() === 'question' ? { chip: { type: 'questions' } } : null
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    ? { chip: { type: 'before', date: value } }
    : null
}

/** Turns every finished filter word into a chip; what cannot be resolved stays text. */
export function takeFilters(
  input: SearchInput,
  sources: FilterSources,
): SearchInput & { group: SearchGroup | undefined } {
  let chips = input.chips
  let group: SearchGroup | undefined
  const text = input.text.replace(FINISHED, (match, lead: string, word: string, offset: number) => {
    // A closing quote completes a filter, even if it is the last token.
    if (offset + match.length === input.text.length && !word.endsWith('"')) return match
    const taken = readFilter(word, sources)
    if (!taken) return match
    if (taken.chip) chips = withChip(chips, taken.chip)
    group = taken.group ?? group
    return lead
  })
  // Taking a word out must not leave the doubled space behind.
  return { text: text === input.text ? text : text.replace(/\s{2,}/g, ' ').replace(/^\s+/, ''), chips, group }
}

export interface PendingFilter {
  kind: 'course' | 'semester' | 'label'
  partial: string
  /** The text in front of the unfinished filter word. */
  before: string
}

/** The filter word being typed right now, which gets suggestions. */
export function pendingFilter(text: string): PendingFilter | null {
  const match = /(^|\s)(?:(in|course|semester):("[^"]*|[^\s"]*)|#([\p{L}\p{N}_-]*))$/iu.exec(text)
  if (!match) return null
  const before = text.slice(0, match.index + match[1].length)
  if (match[4] !== undefined) return { kind: 'label', partial: match[4], before }
  const kind = match[2].toLocaleLowerCase() === 'semester' ? 'semester' : 'course'
  return { kind, partial: match[3].replace(/^"/, ''), before }
}

export function suggestChips(pending: PendingFilter, sources: FilterSources, labels: string[]): SearchChip[] {
  const wanted = foldName(pending.partial)
  if (pending.kind === 'label')
    return labels
      .filter((label) => foldName(label).includes(wanted))
      .slice(0, 8)
      .map((name) => ({ type: 'label', name }))
  const type = pending.kind
  return (type === 'course' ? sources.courses : sources.semesters)
    .filter((entry) => namesOf(entry).some((name) => name.includes(wanted)))
    .slice(0, 8)
    .map((entry) => ({ type, id: entry.id, name: entry.name }))
}

export interface SearchRequest extends SearchInput {
  group?: SearchGroup | null
  titlesOnly?: boolean
  exclude?: HitKind[]
  limit?: number
}

/** The server request, or null while there is nothing to search for. */
export function searchPath({ text, chips, group, titlesOnly, exclude, limit }: SearchRequest): string | null {
  const query = text.trim()
  if (!query && !chips.length) return null
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (group) params.set('group', group)
  for (const chip of chips) {
    if (chip.type === 'course') params.set('course_id', String(chip.id))
    else if (chip.type === 'semester') params.set('semester_id', String(chip.id))
    else if (chip.type === 'label') params.append('label', chip.name)
    else if (chip.type === 'questions') params.set('questions', 'true')
    else params.set('before', chip.date)
  }
  if (titlesOnly) params.set('titles_only', 'true')
  for (const kind of exclude ?? []) params.append('exclude', kind)
  if (limit) params.set('limit', String(limit))
  return `/api/search/ranked?${params.toString()}`
}

/** The address of the results page for a search. */
export function resultsPageParams({ text, chips, group }: SearchRequest): URLSearchParams {
  const params = new URLSearchParams()
  if (text) params.set('q', text)
  if (group) params.set('tab', group)
  for (const chip of chips) {
    if (chip.type === 'course') params.set('course', String(chip.id))
    else if (chip.type === 'semester') params.set('semester', String(chip.id))
    else if (chip.type === 'label') params.append('label', chip.name)
    else if (chip.type === 'questions') params.set('questions', '1')
    else params.set('before', chip.date)
  }
  return params
}

const positive = (value: string | null) => (value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null)

/** Reads the results page address, including links written for the earlier search page. */
export function readPageParams(
  params: URLSearchParams,
  sources: FilterSources,
): SearchInput & { group: SearchGroup | null } {
  const named = (entries: NamedEntry[], id: number) => entries.find((entry) => entry.id === id)?.name ?? `#${id}`
  let chips: SearchChip[] = []
  const course = positive(params.get('course') ?? params.get('course_id'))
  if (course) chips = withChip(chips, { type: 'course', id: course, name: named(sources.courses, course) })
  const semester = positive(params.get('semester') ?? params.get('semester_id'))
  if (semester) chips = withChip(chips, { type: 'semester', id: semester, name: named(sources.semesters, semester) })
  for (const label of params.getAll('label').slice(0, 8)) chips = withChip(chips, { type: 'label', name: label })
  if (params.get('questions') === '1') chips = withChip(chips, { type: 'questions' })
  const before = params.get('before')
  if (before && /^\d{4}-\d{2}-\d{2}$/.test(before)) chips = withChip(chips, { type: 'before', date: before })
  const tab = params.get('tab') as SearchGroup | null
  const legacy = TYPE_GROUPS[params.get('type') ?? '']
  // A link may carry filter words inside the query, as the earlier search page allowed.
  const raw = params.get('q') ?? ''
  const taken = takeFilters({ text: raw.includes(':') || raw.includes('#') ? `${raw} ` : raw, chips }, sources)
  const text = raw.includes(':') || raw.includes('#') ? taken.text.replace(/\s$/, '') : taken.text
  return {
    text,
    chips: taken.chips,
    group: tab && SEARCH_GROUPS.includes(tab) ? tab : (taken.group ?? legacy ?? null),
  }
}

/** 3: the whole name, 2: a word begins with it, 1: every word occurs, 0: no match. */
export function nameMatch(name: string, query: string): number {
  const folded = foldName(name)
  const wanted = foldName(query.trim())
  if (!wanted) return 0
  if (folded === wanted) return 3
  if (folded.startsWith(wanted)) return 2
  const words = wanted.split(/\s+/)
  const parts = folded.split(/[^\p{L}\p{N}]+/u)
  if (words.every((word) => parts.some((part) => part.startsWith(word)))) return 2
  return words.every((word) => folded.includes(word)) ? 1 : 0
}
