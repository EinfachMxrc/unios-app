// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ReactNode } from 'react'

export interface PaletteRow {
  /** Unique in the list and usable as an element id. */
  id: string
  content: ReactNode
  run: (newTab: boolean) => void
  disabled?: boolean
  /** Known the moment it is typed, so Enter need not wait for the server. */
  immediate?: boolean
}

export interface PaletteSection {
  id: string
  heading?: string
  rows: PaletteRow[]
}

/**
 * The result list under the palette field. The field keeps the focus while the
 * arrow keys move the highlight, so typing can continue at any moment.
 */
export function PaletteList({
  listId,
  label,
  sections,
  active,
  busy,
  onPoint,
  children,
}: {
  listId: string
  label: string
  sections: PaletteSection[]
  active: string | undefined
  busy: boolean
  onPoint: (id: string) => void
  children?: ReactNode
}) {
  return (
    <div className="command-list" data-busy={busy || undefined}>
      <div id={listId} role="listbox" aria-label={label} aria-busy={busy}>
        {sections
          .filter((section) => section.rows.length)
          .map((section) => (
            <div
              key={section.id}
              role="group"
              className="command-section"
              data-section={section.id}
              aria-label={section.heading}
            >
              {section.heading && (
                <p className="command-section-label" aria-hidden="true">
                  {section.heading}
                </p>
              )}
              {section.rows.map((row) => (
                <div
                  key={row.id}
                  id={row.id}
                  role="option"
                  className="command-item"
                  aria-selected={row.id === active}
                  aria-disabled={row.disabled || undefined}
                  // The field keeps the focus; a row is chosen without taking it.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => onPoint(row.id)}
                  onClick={(event) => {
                    if (!row.disabled) row.run(event.ctrlKey || event.metaKey)
                  }}
                  onAuxClick={(event) => {
                    if (event.button === 1 && !row.disabled) row.run(true)
                  }}
                >
                  {row.content}
                </div>
              ))}
            </div>
          ))}
      </div>
      {children}
    </div>
  )
}
