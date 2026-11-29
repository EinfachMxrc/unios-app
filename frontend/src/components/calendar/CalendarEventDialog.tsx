// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RefObject } from 'react'
import { MapPin, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { localDate } from '@/api'
import { CalendarEventForm } from '@/components/CalendarEventForm'
import { Button } from '@/components/ui/button'
import type { useCalendarMutation } from '@/hooks/useCalendarMutation'
import { useT } from '@/i18n/useT'
import type { CalendarDraft } from '@/lib/calendarEditing'
import type { CalendarAppointment } from '@/lib/calendarLayout'
import { splitAppointmentTitle } from '@/lib/timetable'

export type CalendarEditor = { event: CalendarAppointment | null; draft: CalendarDraft }

/** One dialog to read an appointment, change it, or write a new one. */
export function CalendarEventDialog({
  selected,
  editor,
  editorEvent,
  mutation,
  editable,
  opener,
  fallback,
  onSelect,
  onEdit,
}: {
  selected: CalendarAppointment | null
  editor: CalendarEditor | null
  editorEvent: CalendarAppointment | null
  mutation: ReturnType<typeof useCalendarMutation>
  editable: boolean
  /** Where the focus returns to, and where it goes if that is gone. */
  opener: RefObject<HTMLElement | null>
  fallback: RefObject<HTMLButtonElement | null>
  onSelect: (event: CalendarAppointment | null) => void
  onEdit: (editor: CalendarEditor | null) => void
}) {
  const { t } = useT('deadlines')
  const { t: workspace } = useT('calendarWorkspace')
  return (
    <Dialog.Root
      open={!!selected || !!editor}
      onOpenChange={(open) => {
        if (!open && !mutation.busy) {
          onSelect(null)
          onEdit(null)
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="calendar-dialog-overlay" />
        <Dialog.Content
          className="calendar-event-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            ;(opener.current?.isConnected ? opener.current : fallback.current)?.focus()
          }}
        >
          <Dialog.Title>
            {editor
              ? t(editor.event ? 'calendarEdit' : 'calendarNew')
              : selected
                ? splitAppointmentTitle(selected.title).title
                : ''}
          </Dialog.Title>
          <Dialog.Description>
            {selected ? localDate(selected.starts_at, { dateStyle: 'full', timeStyle: 'short' }) : ''}
            {selected?.ends_at && ` – ${localDate(selected.ends_at, { dateStyle: 'medium', timeStyle: 'short' })}`}
            {editor && t('calendarTimezone')}
          </Dialog.Description>
          {editor ? (
            <CalendarEventForm
              key={`${editor.event?.id ?? 'new'}:${editor.draft.starts_at}`}
              event={editorEvent}
              draft={editor.draft}
              busy={mutation.busy}
              onCancel={() => {
                onEdit(null)
                onSelect(editor.event)
              }}
              onSave={async (draft) => {
                if (await mutation.save(draft, editorEvent ?? undefined)) {
                  onEdit(null)
                  onSelect(null)
                }
              }}
            />
          ) : (
            <>
              <p className="calendar-event-zone">{t('calendarTimezone')}</p>
              {selected && splitAppointmentTitle(selected.title).location && (
                <p className="calendar-event-room">
                  <MapPin size={16} aria-hidden="true" />
                  {splitAppointmentTitle(selected.title).location}
                </p>
              )}
              <p className="calendar-event-origin">{t(selected?.personal ? 'calendarPersonal' : 'calendarImported')}</p>
              {selected?.revision && <p className="calendar-duration-hint">{workspace('durationHint')}</p>}
              {selected?.adjusted && (
                <p className="calendar-original-time">
                  {t('calendarOriginalTime', {
                    date: localDate(selected.original_starts_at!, { dateStyle: 'medium', timeStyle: 'short' }),
                  })}
                </p>
              )}
              {selected?.series_adjusted && <p className="calendar-event-origin">{t('calendarSeriesApplied')}</p>}
              {selected?.revision && (
                <div className="calendar-edit-actions">
                  <Button
                    disabled={!editable}
                    onClick={() => {
                      onEdit({ event: selected, draft: selected })
                      onSelect(null)
                    }}
                  >
                    {t('calendarEdit')}
                  </Button>
                  {selected.personal && (
                    <Button
                      variant="ghost"
                      disabled={!editable}
                      onClick={async () => {
                        if (await mutation.remove(selected)) onSelect(null)
                      }}
                    >
                      {t('calendarDelete')}
                    </Button>
                  )}
                  {selected.adjusted && !selected.series_adjusted && (
                    <Button
                      variant="ghost"
                      disabled={!editable}
                      onClick={async () => {
                        if (await mutation.reset(selected)) onSelect(null)
                      }}
                    >
                      {t('calendarReset')}
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
          {mutation.failure && (
            <p className="calendar-edit-error" role="alert">
              {mutation.failure}
            </p>
          )}
          <Dialog.Close disabled={mutation.busy} className="calendar-dialog-close" aria-label={t('calendarClose')}>
            <X size={18} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
