<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Raumbuchung: Belegungsübersicht und Buchen

Stand: 11.12.2026. Ersetzt den manuellen Ablauf („Auswahl einsetzen“, „Raumangebot übernehmen“,
„Buchungskonflikt merken“) aus 0.1.16–0.1.33.

## Was die Hochschule anbietet (aus HAR-Aufzeichnungen des Nutzers)

Der Dienst liegt jetzt unter `meine-dienste.hs-coburg.de/raumbuchung`; `myapps.hs-coburg.de`
wird weiter akzeptiert. Die persönlichen HARs enthalten Sitzung, Name und E-Mail. Sie sind
weder Teil des Repositories noch der Tests; alle Fixtures sind erfunden.

- Räume der Einzelraumbuchung: 4-030, 4-031, 4-032, 4-033 (Gruppenraum), 4-034 bis 4-039
  und 5-U11a (Raum der Stille).
- Es gibt **keine Belegungsliste**. Die Datumsseiten führen alle Zeiten 08:00–21:30 ohne Sperren;
  der Raumplan (`/raumplan/room/…`) ist nur ein Gebäudeplan.
- Prüfung: `GET /raumbuchung/raum-buchen/{raum}/verfuegbarkeit` bzw.
  `/raumbuchung/kategorie-buchen/8/verfuegbarkeit` mit `capacity`, `date`, `time` und `duration`
  (Sekunden).
  - Frei: Überschrift „Raumbuchung am TT.MM. HH:MM für …“, Satz „Der Raum X steht zur Verfügung.“
    und Link „Raum verbindlich buchen“ auf `/raumbuchung/buchen/X/?from=<Unix>&duration=<Sekunden>`.
  - Nicht frei (für die Kategorie aufgezeichnet): „Leider steht kein Raum … zur Verfügung.“, dazu
    eine Tabelle „Alternative Termine“ mit Raum, Von, Bis und Buchungslink.
  - Mehr als 14 Tage voraus: Hinweis „Räume dürfen maximal 14 Tage im voraus gebucht werden“.
- Buchen: `GET /raumbuchung/buchen/X?from=…&duration=…` (die Variante mit Schrägstrich leitet
  mit 301 dorthin um). Bestätigung: „Bestätigung der Buchung“ und „Der Raum X wurde erfolgreich
  am TT.MM.JJJJ um HH:MM Uhr für … reserviert.“

## Live beobachtet (11.12.2026)

- Die Räume sind nur ab **zwei Personen** buchbar (vom Nutzer bestätigt). Die Übersicht fragt deshalb immer mit zwei Personen.
- Wer an einem Tag schon einen Arbeitsraum gebucht hat, bekommt für **jede** weitere Prüfung dieses Tages den Dialog
  „Sie dürfen diesen Raum/Raumgruppe maximal 1 pro mal Tag buchen!“. Für diesen Tag lässt sich die Belegung dann nicht
  ermitteln; UniOS zeigt das als eigenen Zustand („day-limit“).
- Außerhalb der Öffnungszeiten (z. B. Sonntag, Samstag außer etwa 11–14 Uhr) kommen unklare Antworten. Ihr Text ist noch
  nicht erfasst; die App zeigt den Hinweis der Hochschule an und stoppt einen Tag nach sechs unklaren Antworten ohne eine
  eindeutige. Nur wenn noch nie ein Tag eindeutig war, pausiert die Übersicht bis „Aktualisieren“.

## Wie die Übersicht entsteht

Die Desktop-App öffnet ein eigenes Hochschulfenster; die Anmeldung dort erledigt der Nutzer selbst.
Schließt er das Fenster, wird es nur ausgeblendet, damit die Anmeldung bis zum Beenden der App
nutzbar bleibt. Danach fragt UniOS die Prüfadresse für jeden Raum ab. Pro Raum und Tag beginnt das
mit Drei-Stunden-Blöcken:

- angeboten → alle Halbstunden des Blocks frei,
- abgelehnt → Block halbieren, bis die belegte Halbstunde feststeht; ist die erste Hälfte frei, muss
  eine verbleibende einzelne Halbstunde belegt sein (ohne weitere Anfrage),
- „Alternative Termine“ aus Ablehnungen werden als frei übernommen, wenn Von/Bis zum Link passen,
- unklare Antworten bleiben „unklar“ und werden nicht weiter geteilt,
- schon begonnene Halbstunden von heute werden nicht abgefragt.

Ein freier Tag kostet damit 5 Anfragen pro Raum (bei 11 Räumen etwa 55), jede Belegung einige mehr.
Es läuft immer nur eine Anfrage; die native Brücke erzwingt mindestens eine Sekunde Abstand. Zuerst
kommt der gezeigte Tag, danach die übrigen der 14 buchbaren Tage. Solange die Seite offen ist, wird
heute alle 15 Minuten aufgefrischt und spätere Tage alle zwei Stunden. Nach dem Verlassen der Seite
wird nur der erste Durchlauf zu Ende geführt. Die Ergebnisse liegen lokal im Browser-Speicher der
App, nicht auf dem Server.

„Belegt“ ist eine Ableitung: Die Hochschule hat ein Intervall abgelehnt, und durch Teilen wurde
eingegrenzt, welche Halbstunde die Ablehnung verursacht. Andere Buchende oder Namen sieht UniOS nie.

## Buchen

Ein Klick auf eine freie Zelle öffnet einen Dialog mit der zusammenhängend freien Dauer (höchstens
drei Stunden) und der Personenzahl. „Verbindlich buchen“ prüft den Zeitraum sofort noch einmal.
Nur wenn die Hochschule genau dieses Intervall anbietet, ruft UniOS `book_room` auf. Die native
Brücke akzeptiert nur ein Angebot, das die Hochschule in den letzten 120 Sekunden gezeigt hat,
und verbraucht es dabei. Dann wird genau der verifizierte Buchungslink einmal abgerufen.

- „Gebucht“ meldet UniOS nur, wenn der Bestätigungssatz Raum, Datum, Uhrzeit und Dauer genau
  nennt. Die angezeigte E-Mail-Adresse wird nicht ausgelesen.
- Jede andere Antwort, ein Fehler oder Timeout nach dem Senden ergibt „unklar“ mit dem Hinweis, die
  E-Mails oder die Raumbuchung zu prüfen. Eine Buchungsanfrage wird nach dem Senden nie abgebrochen.
- Gebuchte Zeiten erscheinen als „deine Buchung“.

## Sicherheit der Brücke

- Feste Skripte (`room_availability.js`, `room_book.js`), nur Same-Origin-GET mit
  `redirect: 'error'`, höchstens 256 KiB Antwort.
- HTML wird in einem nicht eingefügten Template gelesen; Skripte, Bilder und Iframes bleiben inert.
- Exportiert werden nur Status, Raum, Startzeit und Dauer, keine Cookies, Header, Rohseiten oder
  persönlichen Angaben.
- Rust prüft Datum, Uhrzeit, Raumliste, Dauer und Fensteradresse, bevor ein Skript läuft.

## Nicht verifiziert

- Die Ablehnung einer **Einzelraum**-Prüfung wurde nicht aufgezeichnet. Erkannt wird jede
  Überschrift zum angefragten Tag und Beginn mit genau einem „Leider steht … zur Verfügung.“ und
  ohne Buchungslink. Weicht die echte Seite ab, zeigt die Übersicht „unklar“ statt „belegt“.
- Die Bestätigung ist für „30 min“ aufgezeichnet. Ganze Stunden werden als „1:00 h“, „1 h“ oder
  „60 min“ akzeptiert.
- Stornieren ist nicht eingebaut; dafür gibt es die Seite der Hochschule (Knopf
  „Hochschulfenster zeigen“).
- Ob die Hochschule Anfragen in dieser Menge auf Dauer hinnimmt, ist offen. Bei Fehlern pausiert
  die Übersicht eine Minute.

## Prüfung

- `cargo test room_booking`: Fensteradressen, Eingaben, Angebotsbindung.
- Vitest (`src/lib/rooms.test.ts`): Zeitzonen, Scan-Verfahren, Hintergrund-Scanner, beide nativen
  Skripte gegen erfundene Antworten.
- Playwright (`e2e/rooms.spec.ts`): Anmeldung, automatisches Füllen, Buchen, inzwischen vergebene
  Zeit, 14-Tage-Grenze, verlorene Anmeldung.
- Die Abnahme mit echtem Konto steht in `docs/MANUELL_TESTEN.md`.
