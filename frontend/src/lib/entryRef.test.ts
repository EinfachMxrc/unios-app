// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, expect, it } from 'vitest'
import { entryAt, entryFromPath, entryPath } from './entryRef'

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ORIGIN = window.location.origin

afterEach(() => {
  document.body.innerHTML = ''
  window.getSelection()?.removeAllRanges()
})

const at = (html: string, selector: string) => {
  document.body.innerHTML = html
  return entryAt(document.querySelector(selector)!, ORIGIN)
}

it('finds the trashable entry behind each of its own paths', () => {
  for (const kind of ['note', 'task', 'jot'] as const)
    expect(entryFromPath(entryPath(kind, ID))).toEqual({ kind, id: ID })
  expect(entryFromPath('/material/4?page=2')).toBeUndefined()
  expect(entryFromPath('/notes?new=1')).toBeUndefined()
  expect(entryFromPath('/tasks/not-an-id')).toBeUndefined()
})

it('reads a marked row with its title', () => {
  const found = at(`<ul><li data-entry="task:${ID}" data-entry-title="Blatt 4"><button>○</button></li></ul>`, 'button')
  expect(found).toMatchObject({ to: `/tasks/${ID}`, title: 'Blatt 4', trash: { kind: 'task', id: ID } })
})

it('lets a link inside a row speak for itself', () => {
  const found = at(`<div data-entry="note:${ID}"><a href="/courses/3">Analysis</a></div>`, 'a')
  expect(found).toMatchObject({ to: '/courses/3', title: 'Analysis' })
  expect(found?.trash).toBeUndefined()
})

it('offers open and copy, but no trash, for a path marker', () => {
  const found = at('<div data-entry-path="/material/7"><span>Skript</span><a href="/x">x</a></div>', 'span')
  expect(found).toMatchObject({ to: '/material/7' })
  expect(found?.trash).toBeUndefined()
})

it('leaves other sites, server files, fields and bad markers to the browser', () => {
  expect(at('<a href="https://example.invalid/">Moodle</a>', 'a')).toBeNull()
  expect(at('<a href="/files/3">PDF</a>', 'a')).toBeNull()
  expect(at(`<li data-entry="task:${ID}"><input></li>`, 'input')).toBeNull()
  expect(at('<li data-entry="course:3">x</li>', 'li')).toBeNull()
  expect(at('<p>Text</p>', 'p')).toBeNull()
})

it('stays out of modal dialogs', () => {
  expect(at('<dialog open><a href="/courses/3">Analysis</a></dialog>', 'a')).toBeNull()
  const beside = '<div role="dialog"><a href="/courses/3">Analysis</a></div>'
  expect(at(beside, 'a')).not.toBeNull()
  document.body.style.pointerEvents = 'none'
  expect(at(beside, 'a')).toBeNull()
  document.body.style.pointerEvents = ''
})

it('keeps the browser menu on selected text', () => {
  document.body.innerHTML = `<li data-entry="task:${ID}"><span>Blatt 4</span></li>`
  const span = document.querySelector('span')!
  const range = document.createRange()
  range.selectNodeContents(span)
  window.getSelection()!.addRange(range)
  expect(entryAt(span, ORIGIN)).toBeNull()
})
