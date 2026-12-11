// SPDX-License-Identifier: AGPL-3.0-or-later
export default {
  title: 'Räume & Buchung',
  intro: 'Belegung der Arbeitsräume für die nächsten zwei Wochen – direkt aus der Raumbuchung der Hochschule.',
  days: 'Tag wählen',
  today: 'Heute',
  room: 'Raum',
  quietRoom: '5-U11a · Raum der Stille',
  groupRoom: '4-033 · Gruppenraum',
  grid: 'Belegung am {{day}}',
  free: 'frei',
  busy: 'belegt',
  unknown: 'unklar',
  past: 'vorbei',
  mine: 'deine Buchung',
  notScanned: 'noch nicht geprüft',
  cell: '{{room}}, {{from}}–{{to}}: {{state}}',
  connect: 'Bei der Hochschule anmelden',
  showWindow: 'Hochschulfenster zeigen',
  sessionClosed:
    'Melde dich einmal im Hochschulfenster an. Danach füllt UniOS die Übersicht selbst; das Fenster kannst du schließen, die Anmeldung bleibt bis zum Beenden der App bestehen.',
  sessionLogin: 'Die Anmeldung bei der Hochschule fehlt oder ist abgelaufen. Melde dich im Hochschulfenster erneut an.',
  failed: 'Die Raumbuchung hat nicht eindeutig geantwortet. UniOS versucht es in einer Minute erneut.',
  scanning: 'Prüfe {{room}} · {{count}} Anfragen',
  checkedAt: 'Stand {{time}}',
  refresh: 'Aktualisieren',
  dayLimit:
    'An diesem Tag hast du schon einen Arbeitsraum gebucht. Die Hochschule erlaubt eine Buchung pro Tag und zeigt dir für diesen Tag deshalb keine Belegung mehr an.',
  dayLimitBooking:
    'Du hast an diesem Tag schon einen Arbeitsraum gebucht; die Hochschule erlaubt nur eine Buchung pro Tag. Es wurde nichts gebucht.',
  advanceLimit: 'Für diesen Tag nimmt die Hochschule noch keine Buchungen an (höchstens 14 Tage im Voraus).',
  waiting: 'Die Übersicht für diesen Tag wird nach der Anmeldung geladen.',
  scanHint:
    'Frei und belegt stammen aus Anfragen bei der offiziellen Raumbuchung (eine pro Sekunde). Heute wird alle 15 Minuten aktualisiert, spätere Tage alle zwei Stunden, solange diese Seite offen ist. Unklar heißt: Die Antwort war nicht eindeutig – nicht automatisch belegt.',
  bookTitle: 'Raum {{room}} buchen',
  bookDay: '{{day}}, ab {{time}}',
  duration: 'Dauer',
  durationOption: '{{from}}–{{to}} · {{minutes}} min',
  persons: 'Personen',
  bookHint:
    'UniOS prüft den Zeitraum direkt vor dem Buchen noch einmal bei der Hochschule. Die Buchung ist verbindlich; die Bestätigung kommt per E-Mail von der Hochschule.',
  book: 'Verbindlich buchen',
  cancel: 'Abbrechen',
  booking: 'Wird gebucht …',
  booked: 'Gebucht: {{room}} am {{day}}, {{from}}–{{to}}. Die Bestätigung kommt per E-Mail von der Hochschule.',
  bookUnknown:
    'Das Ergebnis der Buchung ist unklar. Prüfe deine E-Mails oder die Raumbuchung im Hochschulfenster, bevor du es erneut versuchst.',
  taken: 'Der Zeitraum ist inzwischen nicht mehr frei. Die Übersicht wird aktualisiert.',
  bookFailed: 'Die Buchung konnte nicht gestartet werden. Es wurde nichts gebucht.',
  browserHint:
    'Die automatische Übersicht und das Buchen aus UniOS gibt es in der Desktop-App, weil die Anmeldung dort in einem eigenen Hochschulfenster bleibt. Im Browser buchst du direkt bei der Hochschule.',
  browserOpen: 'Raumbuchung öffnen',
  unconfigured: 'Für deine Hochschule ist noch keine geprüfte Raumbuchung eingerichtet.',
  source: 'Offizielle Raumbuchung',
  pausedUnclear:
    'Die Hochschule hat auf die ersten Anfragen anders geantwortet als erwartet. Das automatische Prüfen ist angehalten, bis du „Aktualisieren“ drückst.',
  providerHint: 'Hinweis der Hochschule: {{hints}}',
  code: '(Code: {{code}})',
  unclearSummary:
    '{{count}} Antworten waren unklar: {{reasons}}. Diese Felder sind gestreift und gelten nicht als belegt.',
  reason: {
    page: 'Seite nicht erkannt',
    offer: 'Angebot nicht eindeutig',
    refusal: 'Ablehnung nicht zuzuordnen',
    link: 'Buchungslink passt nicht',
    time: 'Uhrzeit passt nicht',
    other: 'sonstiges',
  },
} as const
