<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Änderungen

## Unveröffentlicht

- Behoben: Die Raumübersicht zeigte noch nicht abgefragte Felder wie „unklar“ an. Sie sind jetzt grau („noch nicht geprüft“), und der Zähler läuft bei jeder Anfrage mit. Unklare Antworten nennen ihren Grund und den Hinweis der Hochschule. Nach sechs unklaren Antworten ohne eine eindeutige hält die Übersicht an, statt weiterzufragen. Geprüft wird mit zwei Personen, dem Mindestwert der Hochschule. Hast du an einem Tag schon gebucht, sagt die Übersicht das, denn die Hochschule erlaubt eine Buchung pro Tag und zeigt dann keine Belegung mehr. Ein geschlossener Tag hält die Prüfung der übrigen Tage nicht mehr an.
- Neu: Räume & Buchung zeigt in der Desktop-App eine Belegungsübersicht aller Arbeitsräume für die nächsten 14 Tage (frei, belegt, unklar, deine Buchung). Nach einmaliger Anmeldung im Hochschulfenster füllt sie sich selbst: zuerst der gezeigte Tag, dann die übrigen. Freie Zeiten lassen sich direkt aus UniOS verbindlich buchen; vorher wird der Zeitraum noch einmal bei der Hochschule geprüft. Raum 4-033 (Gruppenraum) ist dazugekommen, die Raumbuchung läuft über die neue Adresse meine-dienste.hs-coburg.de.
- Entfallen: der manuelle Ablauf „Auswahl einsetzen“, „Raumangebot übernehmen“ und „Buchungskonflikt merken“.
- Geändert: Unterlagen und Aufgaben, die nicht mehr auf Moodle sind, stehen im Kurs eingeklappt unter „Nicht mehr auf Moodle“. Der Zusatz an jeder einzelnen Zeile entfällt. Gelöscht wird nichts.

## 0.1.33 – UniOS-Neuaufbau (10.12.2026)

### Kalender und Fristen

- Neu: Der Kalender ist eine eigene Seite mit einer Kopfzeile aus Heute, Pfeilen, Zeitraum mit Kalenderwoche, den Ansichten Tag, Arbeitswoche, Woche und Monat sowie „Neuer Termin“. Tasten: T (heute), ←/→ (blättern), 1–4 (Ansicht), C (neuer Termin). Die Ansicht wird gemerkt; die Befehlspalette kennt „Neuer Termin“.
- Neu: Monatsansicht mit Terminen und Fristen, auf breiten Bildschirmen mit Spalte für den gewählten Tag; Doppelklick legt einen Termin um 9 Uhr an.
- Neu: Fristen stehen auch im Kalender (Zeile über dem Wochenraster, Monat, Handy-Liste) und öffnen die Schnellansicht.
- Neu: Die Seite „Fristen“ gruppiert nach Überfällig, Heute, Diese Woche, Nächste Woche, Später, Ohne Datum und eingeklappt Erledigt; je Zeile Fälligkeit, Restzeit, Titel, Status und Kurs. Ein offenes Abgabedatum lässt sich direkt in der Zeile bestätigen.
- Neu: Persönlicher Abgabestatus je Abgabe (Nicht begonnen, In Arbeit, Abgegeben, Bewertet) in Schnellansicht und Kursseite. Eine bestätigte Moodle-Abgabe setzt „Abgegeben“ oder „Bewertet“ vor; deine Wahl bleibt, bis Moodle etwas Neues meldet. Der Status ist im Export enthalten.
- Datenbankmigration `ffb2c8d4e0a1`: Der bisherige Arbeitsstand von Aufgaben wird übernommen (Offen → Nicht begonnen, In Arbeit → In Arbeit, Erledigt → Abgegeben). Vor der ersten Nutzung mit echtem Bestand ist ein geprüfter Snapshot nötig.
- Geändert: Abgegebene oder erledigte Fristen verschwinden von der Startseite und zählen in Sammlungen nicht mehr als überfällig oder offen, auch wenn nur du sie so markiert hast.
- Geändert: In der Seitenleiste heißt „Termine“ jetzt „Fristen“, daneben steht „Kalender“ (auch in gespeicherten Anordnungen). Die Handy-Leiste zeigt bis zu sechs Einträge. Alte Links auf den Stundenplan führen zum Kalender.
- Geändert: Quelle sowie Tags und Eigenschaften einer Frist stehen in der Schnellansicht. Die Eigenschaft „Status“ entfällt für Aufgaben zugunsten des Abgabestatus; `PUT /api/metadata/assignment/{id}` lehnt eine Änderung daran mit 422 ab.
- Entfallen: die Fristenansichten Tabelle, Board und Zeitleiste und der separate Fristen-Monat (ersetzt durch die gruppierte Liste und den Kalendermonat), die Karte „Nächste Frist“, die Stundenplanansicht „Liste“ (auf dem Handy zeigt „Woche“ die Woche als Liste) und die Spalte „Dein Tag“ neben Tages- und Wochenraster (bleibt in der Monatsansicht).
- Verschoben: Weitere Hochschultermine, Kalenderverbindung und iCal-Export stehen unter dem Kalender; Rückmeldung, Semesterzeiten und mycampus bleiben unter Fristen.

### Eigene Aufgaben

- Neu: „Meine Aufgaben“ zeigt die Aufgaben nach Fälligkeit (Überfällig, Heute, Nächste 7 Tage, Später, Ohne Datum, Erledigt) oder als Board nach Status. Karten lassen sich ziehen (Maus, Stift, Finger am Griff), mit Umschalt+Pfeiltasten verschieben oder auf dem Handy über eine Auswahlliste umstellen.
- Neu: Restzeit-Chips zeigen „3 Tage überfällig“ (rot), „Heute“ (orange), „In 4 Tagen“ oder das Datum.
- Neu: Unteraufgaben mit Fortschritt, direkt in der Liste oder in der Detailansicht angelegt. Eine Aufgabe nimmt ihre Unteraufgaben in den Papierkorb mit und bringt sie beim Wiederherstellen zurück.
- Neu: Labels je Aufgabe, Filter nach Suchtext, Kurs, Label und Fälligkeit sowie „Als Ansicht speichern“. Gespeicherte Ansichten sind Sammlungen der neuen Art „Eigene Aufgaben“ und erscheinen auch unter Sammlungen.
- Neu: Die Detailansicht öffnet seitlich (auf dem Handy von unten); J und K blättern zur nächsten und vorherigen Aufgabe und speichern Änderungen dabei. In der Liste bewegen J und K den Fokus, C legt eine Aufgabe an.
- Geändert: „Neue Aufgabe“ ist ein Dialog, der für die nächste Aufgabe offen bleibt und Termin, Kurs und Labels behält.
- Entfällt: die Eingabezeile oben in „Meine Aufgaben“ (ersetzt durch den Dialog; die Zeile auf der Startseite bleibt) und der bisherige Bearbeiten-Dialog in der Bildschirmmitte.
- Geändert: Die Startseite zeigt nur Hauptaufgaben mit Unteraufgaben-Fortschritt; als Termin gilt das früheste offene Datum einschließlich Unteraufgaben.
- Intern: Neue Datenbankmigration `ffc4e7a2b9d6` (Unteraufgaben, Reihenfolge, Labels) und `POST /api/tasks/{id}/move`.

### Kurse und Moodle

- Neu: Die Kursliste ist nach Semestern gruppiert und einklappbar; das aktuelle Semester steht oben, ist markiert und als einziges geöffnet. Jede Karte zeigt die nächste Veranstaltung, den Abgaben-Fortschritt und die nächste Prüfung.
- Neu: Die Kursseite beginnt mit vier Kacheln (nächste Veranstaltung, nächste Prüfung, offene Abgaben, Kursnote) und hat die Reiter Inhalte, Aufgaben, Noten, Ankündigungen, Notizen und Ansichten.
- Neu: Inhalte stehen je Moodle-Abschnitt in einklappbaren Blöcken. Aufgaben sind nach „Zu erledigen“, „Frist vorbei“, „Erledigt“ und „Nicht mehr auf Moodle“ gruppiert, mit Restzeit, Abgabestatus, Note, Feedback und Anhängen. Ankündigungen und Forenbeiträge zeigen Text, Forum, Verfasser und Antwortzahl und lassen sich nach Forum filtern.
- Neu: „In Moodle öffnen“ für Kurs, Aufgaben, Notenbuch und Beiträge.
- Neu: Der Moodle-Abgleich liest zusätzlich und ausschließlich lesend das eigene Notenbuch je Kurs, den eigenen Abgabestatus samt Note und Feedback (höchstens 60 Aufgaben je Abgleich, nächste Termine zuerst) und die Anhänge der Aufgaben. Voraussetzung ist, dass die Moodle-Freigabe diese Funktionen anbietet; ausgeblendete Noten oder Aufgaben lassen den bekannten Stand stehen. Neue Datenbankmigration `ffb2c8d4e1f5`; Noten und Abgabestände sind im Export enthalten.
- Neu: Abfragen `GET /api/course-overview` und `GET /api/courses/{id}/summary` liefern Kursliste und Kursseite in je einem Aufruf; die Kursseite ist damit auch offline vorbereitet.
- Geändert: „Überfällig“ heißt eine Aufgabe im Kurs nur, wenn Moodle eindeutig meldet, dass nichts oder nur ein Entwurf abgegeben ist. Termine und Prüfungen ohne Kursangabe werden über den Kursnamen im Titel zugeordnet, nur wenn die Zuordnung eindeutig ist.
- Geändert: Die Gruppenzuordnung steht einklappbar über den Inhalten und öffnet sich selbst, solange ein Vorschlag offen ist. Die Abgabeprüfung erscheint nur noch bei Moodle-Kursen.
- Behoben: Abgaben in Gruppenaufgaben werden mit dem Stand der Gruppe gemeldet.
- Entfallen: der Reiter „Übersicht“ der Kursseite (Schreibtisch, Weitere Werkzeuge und Kursverlauf stehen jetzt unter Inhalte), die Schalter „Alle Semester“ / „Nur aktuelles Semester“ und der Einleitungssatz der Kursliste.

### Notizen und Schnellnotizen

- Neu: Die Notizen-Seite zeigt alle Notizen als Tabelle mit Titel, Vorschau, Kurs und „Zuletzt bearbeitet“, nach Titel, Kurs oder Datum sortierbar und nach Text, Kennung und Kurs filterbar. Darüber liegen bis zu drei „Weiterschreiben“-Karten.
- Neu: Eine neue Notiz beginnt mit dem Cursor im Titel; Enter springt in den Text. „Notiz anlegen“ steht im Kopf der Seite.
- Neu: Schnellnotizen haben die Voreinstellungen Offen, Eingearbeitet, Diese Woche und Alle mit Zahlen. „Einarbeiten“ macht aus einem Eintrag eine eigene Notiz (benannt nach der ersten Zeile, mit Link zurück) und markiert ihn als eingearbeitet; ohne Kurs fragt UniOS zuerst danach. „Wieder öffnen“ nimmt die Markierung zurück, die Notiz bleibt. Auch „In Mitschrift übernehmen“ markiert den Eintrag.
- Neu: Jede Notiz und Schnellnotiz hat eine kurze Kennung (NOT-12, JOT-3). Sie ist in Suche, Befehlspalette und Notizfilter auffindbar, per Klick kopierbar und als Link gültig (`/notes?id=NOT-12`, `/jots#JOT-3`). Neue API: `GET /api/entries/{code}` und `PATCH /api/jots/{id}/status`. Datenbankmigration `ffb4c8d2a6f1` nummeriert vorhandene Einträge nach Alter.
- Geändert: Kopf und Seitenleiste einer Notiz sind aufgeräumt: Kursmarke und Kennung oben; Kennung, Kurs, Daten, Eigenschaften, Verknüpfungen und Versionen auf breiten Fenstern rechts neben dem Text.
- Entfallen: Die Notizliste links neben dem Editor und der Knopf „Notiz wechseln“ (stattdessen „Alle Notizen“), die Willkommensfläche ohne geöffnete Seite und „Neue Mitschrift mit diesem Eintrag“ bei Schnellnotizen (ersetzt durch „Einarbeiten“).
- Behoben: Die Suche mit Typ-Filter zeigte Notizen und Schnellnotizen aus dem Papierkorb.
- Behoben: Der Link „Ursprüngliche Schnellnotiz“ in einer Notiz bleibt in der App; „Zum Einarbeiten“ auf der Startseite zeigt nur offene Einträge und öffnet den angeklickten.

### Suche und Befehle

- Neu: Strg/⌘+K zeigt eine einzige, nach Güte sortierte Trefferliste über Kurse, Notizen, Schnellnotizen, Unterlagen, Markierungen, Eingang, eigene Aufgaben, Abgaben, Termine, Fristen, Prüfungen, Karten, Forenbeiträge, Projekte, Übungen, Programmier- und Prüfungsaufgaben und Uni-Mail. Tab und Umschalt+Tab wechseln die Reiter (Alle, Notizen, Unterlagen, Aufgaben, Termine, Karten, Kurse, Sonstiges).
- Neu: `in:Kurs`, `#label`, `semester:Name`, `has:question` und `before:JJJJ-MM-TT` werden zu Filter-Chips mit Vorschlägen; die Rücktaste im leeren Feld entfernt den letzten.
- Neu: Strg/⌘+Enter öffnet einen Treffer in einem neuen UniOS-Tab, Umschalt+Enter die Ergebnisseite.
- Neu: Strg/⌘+P „Schnell öffnen“ sucht nur in Titeln und antwortet beim Tippen; Strg/⌘+Umschalt+P zeigt alle Befehle. Bei leerem Feld stehen die zuletzt geöffneten Einträge oben.
- Neu: Gefundene eigene Aufgaben öffnen sich direkt zum Bearbeiten, Karten an ihrer Stelle in der Kartenliste.
- Neu: Abfrage `GET /api/search/ranked` mit einer gemeinsamen Rangfolge und Zeitbudget. Reicht die Zeit nicht, nennt die Antwort die nicht durchsuchten Arten. Umlaute und angefangene Wörter werden gefunden („uebung“ und „ubung“ finden „Übung“). Keine neue Datenbankmigration.
- Geändert: Die Suchseite ist eine Ergebnisseite mit derselben Liste, denselben Reitern und Chips; die Adresse bleibt teilbar, ältere Suchlinks funktionieren weiter. Tippen sucht sofort.
- Geändert: Jede Unterlage erscheint einmal, mit der besten Fundstelle (bisher eine Zeile je Seite mit Treffer).
- Geändert: In der Befehlspalette bleibt der Cursor im Feld; die Pfeiltasten wählen, Enter öffnet den markierten Treffer (bisher: die Suchseite).
- Entfallen: Die vier Felder der alten Suchseite (Suchbegriff mit Schaltfläche „Suchen“, Kurs, Semester, Art) und die Filterknöpfe der Palette; dafür gibt es Reiter und Chips. Die aufklappbare Dokumentvorschau entfällt, weil die Fundstelle direkt unter dem Treffer steht.
- Entfallen: Das ständig sichtbare Erfassungsfeld unten in der Palette. Schnell festhalten ist eine eigene Ansicht (Strg/⌘+Alt+N oder der Eintrag „Schnell festhalten“).

### Lernen und Karteikarten

- Neu: Karteikarten zeigen jeden Stapel als Kachel mit Neu, Lernen und Fällig, Kurs und nächster Prüfung, gegliedert in „Bereit zum Lernen“ und „Alles erledigt“, mit Start-Knopf und Kursfilter.
- Neu: Jeder Stapel hat eine eigene Seite mit großen Zahlen, Unterstapeln und Kartenraster (Taste L lernt, Taste C schreibt).
- Neu: „Karten schreiben“ legt Karten direkt in einem Stapel an (Vorderseite, Tab dreht um, Strg/⌘+Enter speichert, die nächste leere Karte folgt). Neue Stapel lassen sich anlegen und einem Kurs zuordnen.
- Neu: Die Lernsitzung zeigt Fortschrittsbalken, die offenen Karten nach Zustand, unter jeder Bewertung das nächste Intervall aus Ankis Planung und am Ende eine Zusammenfassung mit der nächsten Fälligkeit. Ein Klick auf die Karte dreht sie um.
- Neu: Zusammenfassung je Stapel unter `GET /api/anki/study/decks` mit Kurs, Prüfung, heutigen Bewertungen und nächster Fälligkeit.
- Geändert: Die Lernbereiche heißen Überblick, Karteikarten, Übungen und Programmieren. Gespeicherte Übungen samt Verlauf stehen jetzt unter „Übungen“; alte Links auf die Lernübersicht werden weitergeleitet. Der Überblick zeigt die drei Bereiche und die dringendsten Stapel.
- Behoben: Das Bearbeiten einer Karte in der Kartenbibliothek schreibt die Vorderseite nicht mehr zusätzlich in die Rückseite. Formatierte Karten werden dort nur noch angezeigt, damit Formatierung nicht verloren geht.
- Entfällt: Die frühere Stapelliste, die Anzahl „heute geplant · Karten mit Unterstapeln“ je Zeile, die Liste „Kartenzahl je Stapel“ in der Statistik und die Übungen auf der Lernübersicht.

### Prüfungen und Noten

- Neu: Seite „Prüfungen“ (`/exams`) als Zeitstrahl. Vergangene Prüfungen stehen gedimmt über der Heute-Markierung, die nächste offene ist eine hervorgehobene Karte mit „Als Nächstes“, Kurs-Chip und den Tagen bis zum Termin. Prüfungen lassen sich selbst eintragen (Taste C), bearbeiten, archivieren und wiederherstellen.
- Neu: Status je Prüfung (Anstehend, Lernen, Erledigt), Raum und Kurs; verknüpfte Kartenstapel mit offenen Karten; Lernblöcke direkt an der Prüfung planen, übernehmen, starten und entfernen. Erledigte Prüfungen bekommen keine Lernblock-Vorschläge mehr. Anmeldestand und Nachweisbild aus PRIMUSS stehen an der Prüfung; Titel und Termin solcher Prüfungen bleiben beim Portal.
- Neu: Noten als Bericht mit Gesamtschnitt und aktuellem Semester als großen Zahlen, ECTS-Fortschritt, aufklappbaren Semesterbändern und einer Karte je Modul. Module lassen sich einem Kurs zuordnen (auch PRIMUSS-Module); Kurse ohne Modul stehen im Semester zum Erfassen.
- Neu: Teilleistungen je Modul mit Gewicht in Prozent und Ergebnis, direkt in der Karte bearbeitbar, auf Wunsch aus einer Prüfung übernommen. Ein Balken zeigt die Anteile; der Zwischenstand wird nie als Modulnote gespeichert. Entfernte Teilleistungen lassen sich zurückholen, frühere Werte bleiben im Verlauf.
- Geändert: Die Bereiche „Fortschritt“, „Semestermatrix“ und die flache Modulliste auf der Notenseite sind durch die Kennzahlen und Semesterbänder ersetzt. Verknüpfungen auf Prüfungen führen auf den Zeitstrahl statt auf die Notenseite.
- Geändert: Der Datenexport enthält zusätzlich Module, Teilleistungen, Prüfungsstapel und Lernblöcke. Neue Datenbankmigration `a7c3e1f5b9d2`.

### Einstellungen

- Neu: Einstellungen als flache Bereichsliste (Allgemein, Darstellung, Kalender, Editor, Lernen, Verbindungen, Sicherung, KI/Agent, Tastenkürzel, Über). Jede Zeile hat Titel, kurze Hilfe und das Steuerelement rechts; ein Suchfeld findet Zeilen über alle Bereiche. Einzelne Einstellungen sind verlinkbar (`/settings#appearance.theme`).
- Neu: Verbindungen (Moodle, Hochschulportale, Uni-Mail, Kalender-Abo, Geräte, GitHub) als Karten mit Status; Kalender-Link und Geräteverwaltung öffnen sich direkt darunter. Die Sicherung zeigt oben Zustand, letzte Sicherung, Automatik und Anzahl der Stände.
- Neu: Tastenkürzel ansehen, neu belegen, entfernen und zurücksetzen; Doppelbelegungen werden benannt. Hinweise in Befehlspalette und Seitenleiste zeigen die eigene Belegung.
- Neu: Schriftgröße in Notizen, Rechtschreibprüfung, Zurücksetzen des Mathe-Schnellzugriffs, Kalender-Startansicht und Stundenhöhe, Zugriff für den eigenen Agenten an- und ausschalten.
- Geändert: Ruhezeit, Fristwarnung und Intervalle speichern je Zeile beim Ändern; der Knopf „Einstellungen speichern“ entfällt. Frühere Bereiche „Erinnerungen“, „Daten & Sync“ und „Feedback“ gehen in Kalender, Sicherung/Verbindungen und Über auf; alte Links führen weiter dorthin.
- Geändert: Technik (Sync- und Sicherungsintervall, Gerätewechsel, Abgabe über die App, Systemseite) steht je Bereich unter „Erweitert“.

### Dateien, Angepinnt und Papierkorb

- Neu: Eigene Dateien und Hochschulunterlagen als Kachelraster mit Typ-Symbol oder Vorschau (Bilder, erste PDF-Seite), Typ-Plakette, Name und Datum; die Liste ist per Umschalter wählbar und bleibt gewählt. Beide Seiten haben Suche; Hochschulunterlagen lassen sich sortieren und zeigen jetzt auch mehr als 50 Dokumente (Seiten).
- Neu: Ablageleiste unter den eigenen Dateien: Link einfügen, Dateien auf die Seite ziehen, aus der Zwischenablage einfügen oder auswählen. Die Zuordnung zu Kurs und Abschnitt öffnet sich als Dialog an der Datei; gespeicherte Links lassen sich einem Kurs zuordnen. Die Desktop-App reicht gezogene Dateien jetzt an die Seite weiter.
- Neu: Seite „Angepinnt“ über alle Bereiche, nach Kurs und Art gruppiert und nach Art filterbar. Anpinnen-Knöpfe an Kursen, Unterlagen, Notizen, Schnellnotizen, Aufgaben, Abgaben und Fristen, Prüfungen, Projekten, Sammlungen, Sprachnotizen, Übungsfragen, Lern- und Programmieraufgaben. „Angepinnt“ steht in der Seitenleiste unter „Neue Notiz“ und unter „Mehr“.
- Geändert: Papierkorb als Tabelle mit Titel und Typ-Symbol, Art, Kurs und „gelöscht vor …“, Textfilter, Filter nach Art und Kurs sowie Wiederherstellen und Endgültig löschen je Zeile.
- Geändert: „Mehr“ zeigt zuerst „Deine Inhalte“ (Angepinnt, Eigene Dateien, Hochschulunterlagen, Schnellnotizen, Sammlungen, Sprachnotizen, Papierkorb) als Karten mit Kurzbeschreibung und Anzahl; die Gruppe „Wissen“ geht darin auf, „Seitenleiste anpassen“ steht im Seitenkopf.
- Entfallen: Die frühere Listenansicht der eigenen Dateien mit gemeinsamer Kurs-/Abschnittswahl über der Liste; der Ordnerpfad steht jetzt eingeklappt unter den Dateien.
- Neu (Backend): Anpinnen für alle Eintragsarten (Kurse, Unterlagen, Notizen, Schnellnotizen, Aufgaben, Abgaben, Fristen, Prüfungen, Projekte, Lernthemen, Übungen, Lern- und Coding-Aufgaben, Sammlungen, Sprachnotizen, Links) unter `/api/pins`. Einträge im Papierkorb behalten ihren Pin und erscheinen nach dem Wiederherstellen wieder; die Pins sind im Export enthalten. Neue Datenbankmigration `ffa2c8d5e1f6`.
- Neu (Backend): `/api/library/own` führt Dateien aus dem Ordner, daraus übernommene Unterlagen und gespeicherte Links zusammen; `/api/library/documents` listet Hochschulunterlagen mit Suche, Sortierung und Seiten. Eigene Dateien lassen sich über `/api/drop/upload` hinzufügen (vorhandene Dateien werden nie überschrieben), Bilder im Ordner haben eine Vorschau.

### Rahmen und Detailseiten

- Neu: Die ausgeblendete Seitenleiste gleitet herein, sobald der Mauszeiger am linken Fensterrand ruht, und verschwindet wieder; die Stecknadel heftet sie dauerhaft an.
- Neu: Die Datumskarte wechselt zwischen fälligen Aufgaben, Fristen der nächsten sieben Tage, heutigen Terminen und fälligen Karten. Ein Klick öffnet genau die genannte Liste; beim Zeigen oder per Tastatur steht die Zeile still.
- Neu: Rechtsklick (oder die Menütaste) auf Zeilen, Karten, Links und Tabs: in neuem Tab öffnen, Link kopieren, bei Notizen, Aufgaben und Schnellnotizen „In den Papierkorb“ mit „Rückgängig“; Tabs zusätzlich schließen und andere schließen. Umschalt+Rechtsklick zeigt weiter das Browsermenü.
- Neu: Eigene Aufgaben haben eine Seite (`/tasks/…`) mit Titel, Notizen und Detailleiste.
- Neu: Notizen, Aufgaben und Unterlagen haben eine Detailleiste mit Eigenschaften und Verknüpfungen, die sich einklappen lässt. „Gehört zusammen“ zeigt Kurs, Quelldatei, Abgabe oder Schnellnotiz eines Eintrags.
- Neu: Verknüpfungen zwischen allen Eintragsarten, jetzt auch mit eigenen Aufgaben, Fristen, Sprachnotizen und Eingangsfunden; die Suche danach mischt die Arten und nennt den Kurs. Endgültig gelöschte Aufgaben nehmen ihre Verknüpfungen mit.
- Neu: Nach einem Update zeigt „Was ist neu“ einmal die Änderungen aus diesem Protokoll.
- Geändert: Beim PDF liegen Datei-Eigenschaften, Verknüpfungen und Textindex im neuen Reiter „Details“; „Mehr“ und der Reiter „Markierungen“ enthalten sie nicht mehr. In der Notiz ersetzt die Detailleiste den Aufklapper „Notizdetails“.

## 0.1.32 – Neues Design, neue Startseite und eigene Aufgaben (25.11.2026)

- Neu: Komplett neues Design. Titelleiste mit Vor/Zurück, Seitenleiste direkt im Fenster mit Uli und dem heutigen Datum, Tabs und Seite in einem Panel, Schrift Inter, Petrol aus Uli als Markenfarbe und Orange für „jetzt“. Das bisherige globale Stylesheet ist gelöscht; nur die Raster einzelner Seiten wurden ohne alte Optik übernommen.

- Neu: Eigene Aufgaben mit Status (offen, in Arbeit, erledigt), Termin, Kurs und Notizen unter Termine → Meine Aufgaben und auf der Startseite; Löschen geht über den Papierkorb mit „Rückgängig“, die Daten sind im Export enthalten. Neue Datenbankmigration `ffa1b7c3d9e4`.
- Neu: Startseite mit Tagesbriefing in kurzen Sätzen, Reitern für Fristen und Aufgaben, fälligen Kartenstapeln, offenen Schnellnotizen und dem Tagesplan mit Jetzt-Linie.
- Neu: Datumskarte mit den heutigen Terminen und Zähler für fällige Aufgaben und Karten in der Seitenleiste.
- Neu: Die Befehlspalette zeigt „Anlegen“ (Notiz, Aufgabe) vor den Befehlen; Strg/⌘+Alt+N öffnet die Schnellerfassung von überall.
- Neu: Die Notizseite bietet ohne geöffnete Seite „Weiterschreiben“ mit den zuletzt bearbeiteten Notizen.
- Geändert: Feste Kursfarben als Marken in Listen, Karten und Tagesplan.
- Geändert: Die Suche findet schon das angefangene letzte Wort („Übungs“ findet „Übungsblatt“).
- Behoben: Abgegebene Fristen zählen in Sammlungen nicht mehr als überfällig; eine unlesbare Abgabeprüfung bricht keine Sammlung mehr ab.

## 0.1.31 – Notion-Tastatur und Markdown einfügen (20.10.2026)

- Behoben: Eingefügter Markdown-Text (Überschriften, Formeln `$…$`/`$$…$$`, Tabellen, Bilder, Listen) wird beim Einfügen in Blöcke umgewandelt statt mit den Zeichen angezeigt; verschachtelte Listen und gespeicherte Bilder werden dabei erkannt.
- Neu: Tab/Umschalt+Tab verschachtelt jeden Block wie in Notion (Absatz, Überschrift, Tabelle, Medien, Listen; unter Aufklappbereiche, Hinweise und Zitate hinein). Unterblöcke werden als echte `children` gespeichert, wandern beim Verschieben und Duplizieren mit, und Rücktaste/Enter am Anfang zurückrücken.
- Neu: Notion-Tastenkürzel: ⌘/Strg+Umschalt+↑/↓ verschiebt, ⌘/Strg+D dupliziert, ⌘/Strg+Alt+0–8 wandelt den Block um, ⌘/Strg+Enter hakt Aufgaben ab oder klappt auf. Das Blockmenü bietet „Umwandeln in“.
- Geändert: `>` + Leerzeichen erzeugt wie in Notion einen Aufklappbereich, `"` + Leerzeichen ein Zitat.
- Geändert: Der Markdown-Export trennt verschachtelte Blöcke mit Leerzeilen; jeder Blocktyp darf Unterblöcke enthalten.

## 0.1.30 – Notizen als Block-Editor (16.10.2026)

- Neu: Der Notizeditor wurde nach dem Vorbild von Notion neu gebaut. Notizen bestehen aus Blöcken: `/` fügt Blöcke ein (Überschriften, Listen, Checklisten, Aufklappbereiche, Zitate, Tabellen, Code, Lernkästen, Formeln, Lernwerkzeuge, Medien, Verknüpfungen), `[[` verlinkt Notizen, eine Leiste über der Auswahl formatiert Text, ein Griff links neben jedem Block verschiebt, dupliziert und entfernt ihn. Dazu Gliederung, Fokus und ein „Einfügen“-Menü für Touch.
- Neu: Ältere Versionen zeigen Block für Block, was sich seitdem geändert hat.
- Geändert: Der Markdown-Quelltextmodus und die frühere Studio-Werkzeugleiste entfallen. Markdown bleibt als Tipp-Kürzel, Import und Export. Favoriten und zuletzt benutzte Formelvorlagen der alten Leiste sind entfallen.
- Geändert (Speicherformat): Neue Notizversionen sind Blockdokumente (JSON, `unios-note-blocks`). Ältere Markdown-Versionen bleiben unverändert und werden beim Lesen umgewandelt; die nächste Speicherung legt eine neue Version an. Die API liefert zusätzlich `document`; `body` bleibt die Markdown-Ansicht. Der Export enthält je Notiz `.md` und `.json`.
- Geändert: Lokale Entwürfe und das Zusammenführen arbeiten blockweise.
- Neu: Der Backup-Ordner lässt sich im Systemdialog auswählen statt als Pfad einzutippen.
- Behoben: Blöcke ließen sich am Griff nicht ziehen; Escape im Slash-Menü schloss das Notiz-Fenster neben dem PDF; nach Menüs ging der Cursor verloren.

## 0.1.29 – Lokaler Modus ohne Server und viele Korrekturen (16.10.2026)

- Neu: Beim ersten Start der Desktop-App lässt sich „Nur auf diesem Gerät nutzen“ wählen. UniOS läuft dann mit einer lokalen Datenbank, ohne eigenen Server. Bestehende Installationen behalten ihren Modus; ein späterer Wechsel auf einen Server geht nur über die geprüfte Datenübernahme.
- Neu: Kurs-Schreibtisch und geräumigere PDF-Mitschrift (Details in docs/qa/course-desk-20261016).
- Behoben (Backup/Migration): Das Anki-Backup hält die Collection-Sperre und übernimmt offene Review-Receipts; ein Restore ohne Anki im Backup entfernt eine später angelegte Sammlung; KI-Modellwahl ist im Backup, der KI-Schlüssel wandert bei der Server-Migration mit; Restore ersetzt gleich große, geänderte Dateien und rotiert die Corpus-Epoche.
- Behoben (Kalender): Ausgeblendete Stundenplan-Slots und die konfigurierte Zeitzone gelten jetzt auch für freie Lernblöcke, den Kalender-Export und den KI-Korpus.
- Behoben (Prüfungsmodus): Eine abgelaufene Prüfung gibt Versuche, Berichte, Hinweise und Suche frei.
- Behoben (Papierkorb): Gelöschte Notizen und Schnellerfassungen tauchen nicht mehr im KI-Korpus, im Offline-Suchindex oder bei Smart-Capture-Wiederholungen auf.
- Behoben (Textindex): Fehlgeschlagene, leere oder zu große Dokumente werden nicht mehr alle zwei Sekunden neu eingereiht; Größenlimits von Warteschlange und Parser stimmen überein.
- Behoben (Host): Nach einer Standby-Übernahme starten Hintergrund-Worker und Benachrichtigungs-Job; der Sync-Zyklus startet nach der Einrichtung ohne Neustart.
- Behoben (Fokus): Notiz-Karteikarten ohne Datei-Quelle gehören wieder zu ihrem Kurs.
- Behoben (Oberfläche): PDF-Auszüge und Bildausschnitte bei geschlossenem Notiz-Drawer landen in der gewählten Zielnotiz; Offline-Warteschlangen vergessen eine veraltete Host-Generation und laden Listen nach Teilerfolg neu; der Notizkarten-Dialog bleibt nach einem Workspace-Reset nicht im Ladezustand; Suchausschnitte zeigen die passende Textstelle.
- Behoben (Desktop/Docker): Berechtigung für die Raumprüfung, getrennter Portal-Lesemodus je Fenster, interne Links im Demo- und Wiederherstellungsmodus, `config` im lokalen Docker-Image.
- Logs: Zur Laufzeit gespeicherte Geheimnisse werden sofort geschwärzt.
- Dokumentation: Server-Anleitung auch auf Englisch; neue Komponenten-Tests.

## 0.1.28 – KI-Schlüssel, Backup mit Anki, Navigation, Kursnamen und Kalender (15.10.2026)

- Problem- und Ideenberichte öffnen das passende vorausgefüllte Formular im öffentlichen Repository; der Paket-Workflow kann einen Release-Entwurf mit signiertem Update-Feed vorbereiten.

- KI-Adapter: Anthropic-API-Schlüssel auf der KI-Seite einfügen, dann das Modell aus der Liste des Anbieters wählen (das neueste ist vorgewählt). Keine Modell-IDs mehr in Code oder Konfiguration; der Schlüssel liegt im Schlüsselbund und wird nie angezeigt. Das feste Ausweichmodell ist entfernt, das Monatsbudget reserviert nur noch einen Versuch.
- Behoben: Abgelehnte KI-Anfragen (falscher Schlüssel, Rate-Limit, andere 4xx) sperrten dauerhaft Monatsbudget.
- Behoben: Das eingebaute Backup enthielt die integrierte Anki-Sammlung (Karten, Lernstände, Medien) nicht; Sicherung und Wiederherstellung umfassen sie jetzt.
- Behoben: Ausgeblendete Stundenplan-Slots erschienen weiter im KI-Kontext; eigene Notizkarten fehlten im MCP-Anki-Status; die Verlaufsliste eines Kurses konnte echte Einträge verdrängen.
- Behoben: Nullstellen-Aufgaben mit irrationalen Lösungen wurden angenommen, obwohl sie nicht lösbar sind; abgelaufene Prüfungen sperrten ihre Aufgaben weiter.
- Behoben: Die Desktop-App durfte Links nicht im Browser öffnen (fehlende Berechtigung); ein Moodle-Download mit Weiterleitung ohne Ziel brach mit einem unklaren Fehler ab.
- Server: Alle Deploy-Dateien nutzen denselben Image-Tag (`UNIOS_VERSION`), ein Test prüft ihn gegen die Programmversion.
- Entwicklung: Python 3.13 überall (CI, Typprüfung, Mindestversion); das gesamte Frontend ist mit Prettier formatiert, sodass der Commit-Hook greift.
- Formelanzeige und Syntaxhervorhebung in Aufgabenbeschreibungen werden erst bei Bedarf geladen; das Startpaket hält die bestehende Größengrenze wieder ein.
- Im Markdown-Quelltext bleibt die Schreibposition beim schnellen Weitertippen nach Tab/Enter korrekt; spätes Zurücksetzen des Cursors entfällt.
- Seitenleiste behält beim Wechsel von Uni-Mail und anderen Bereichen ihren Scrollstand.
- Mensabilder bleiben beim Filtern erhalten, begrenzter Server-Cache und passende Ersatzflächen für fehlende Fotos.
- Eigene Kurs-Anzeigenamen, beständige Aktivitätsfilter und Dokumentlinks mit Nachbarn und dreifachem Hervorheben.
- Benachrichtigungsmenü mit Ungelesen-Filter und einzelnen Gelesen-Schaltern; zusätzliche Uli-Reaktionen.
- Termine einzeln, ab diesem Datum oder als Wochenserie bearbeiten; Quellen für iCal gezielt auswählen.
- Geordnetes Beenden des eigenen Mac-Hintergrunddienstes; präzisere Moodle-Zugriffshinweise bei nachweisbar vollständigen Antworten.
- Zehn öffentliche Dependency-PRs gebündelt: SQLAlchemy, filelock, Typer, Ruff, mypy, React Query, Playwright, React-Vite-Plugin, typescript-eslint und Prettier.
- Sieben nachgelieferte Updates ergänzt: MathLive mit Sicherheitskorrekturen, lucide-react, FastAPI, jsdom, Anthropic, Radix UI und Tauri-Frontend-API.
- Der Demomodus lädt keine persönlichen KI-Verbindungen und erlaubt keine Änderungen an deren Schlüsseln; auch CLI-Demos sind ausdrücklich als Demo markiert.
- Qualitätsmatrix und native Paket-Workflows im öffentlichen Repository ergänzt.

## 0.1.24–0.1.27 – Papierkorb, Dateien in der App, eingebautes Backup (13.10.2026)

- Papierkorb: Notizen und Schnellnotizen lassen sich löschen. Direkt danach bietet UniOS „Rückgängig“ an; unter „Mehr → Papierkorb“ liegt alles Gelöschte, bis man es wiederherstellt oder nach einer Rückfrage endgültig löscht (auch alles auf einmal). Gelöschtes verschwindet aus Listen, Suche, Zitaten und Wiki-Links und kommt beim Wiederherstellen unverändert zurück; eine gelöschte Vorlesungsnotiz legt der nächste Moodle-Abgleich nicht neu an.
- Dateien in der App ansehen: Code-Dateien aus den Kursen (Python, Java, C …) öffnen mit Zeilennummern, Hervorhebung, Umbruch und Kopierknopf; CSV als Tabelle (auch mit Semikolon aus deutschem Excel); Bilder mit Originalgröße auf Knopfdruck; Videos und Audio mit Player; Word-Dateien seitenweise und Excel-Tabellen mit Blättern, ohne Office oder LibreOffice. Herunterladen bleibt unter „Mehr“.
- Datensicherung eingebaut (Einstellungen → Daten): einmal einen Ordner wählen (Vorschläge für OneDrive und Dokumente), dann sichert UniOS täglich Datenbank, Notizen, Markierungen, Unterlagen und die nötigen Einstellungen, ohne Restic. Sicherungen holen verpasste Tage nach, alte werden nach deiner Wahl gelöscht. Wiederherstellen nach Eintippen von „WIEDERHERSTELLEN“ beim nächsten Start; der vorherige Stand wird beiseitegelegt. Anmeldedaten und Sitzungen landen nie in der Sicherung.
- Behoben: Ein offenes „Mehr“-Menü in der Unterlagenliste blieb offen und verdeckte die nächste Zeile; es schließt jetzt beim Öffnen eines anderen und beim Klick daneben.

## 0.1.24–0.1.27 – Uli zum Anfassen und Zitate an der genauen Stelle (12.10.2026)

- Uli reagiert: Beim Darüberfahren (oder mit der Tastatur) öffnet Uli die Augen, auch nachts; die Pupillen folgen dem Mauszeiger. Ein Klick lässt Uli winken und etwas Passendes sagen, danach Tipps. Wer schnell viermal klickt, macht Uli schwindelig. Bei reduzierter Bewegung bleiben die Sprüche, die Animationen entfallen.
- Zitate aus der Mitschrift öffnen das PDF an der genauen Stelle: Der Leser scrollt zum zitierten Satz und hebt ihn hervor. Neue Zitate merken sich die Position; bei älteren sucht UniOS den Satz auf der Seite. Das klappt auch direkt aus der Mitschrift neben dem PDF, während man schreibt, und ein zweiter Klick auf dieselbe Quelle springt erneut hin.
- Behoben: Links auf UniOS-Seiten (etwa die Quelle unter einem Zitat) öffneten in der Desktop-App den Browser. Sie bleiben jetzt überall in der App; nur fremde Webseiten öffnen im Browser.
- Behoben: In der Desktop-App konnte ein Link auf eine fremde Seite ohne „neuer Tab“ (etwa „Quelle“ in der Terminliste) das App-Fenster selbst zu Moodle wechseln lassen, ohne Weg zurück. Fremde Seiten öffnen jetzt immer im Browser, die App bleibt stehen.
- Nachweisbilder bei Noten öffnen in einem Fenster in UniOS statt im Browser.
- Behoben: Auf schmalen Handys (320 px) ließen sich „Erweiterungen“ und „myCampus“ seitlich verschieben; Dateifeld und Reiter passen jetzt in die Breite.
- Verbindungskatalog: Rechte stehen lesbar da („Kurse lesen“ statt nur `courses.read`), in klaren Gruppen; leere Gruppen zeigen „Keine“.

## 0.1.24–0.1.27 – Leser und ruhigeres Erscheinungsbild (11.10.2026)

- Neue Befehlspalette im Spotlight-Stil: große Suchzeile, Treffer mit Typsymbol und markiertem Suchbegriff, sichtbare Enter-Aktion, Tastenzeile; Schnellerfassung bleibt im selben Fenster.
- PDF-Leiste neu gruppiert: Seiten, Zoom mit Prozentanzeige und Mitschrift links, kompakte Suche rechts.
- „Heute“ mit Fokuskarte für den nächsten Lernschritt; Seitenleiste als abgesetzte Fläche.
- Notizen ohne doppelten Leerzustand; Auswahlfelder im App-Stil.
- PDF-Zoom als Eingabefeld; der Seitensprung öffnet mit markierter Seitenzahl.
- Filter in der Befehlspalette nach Typ und Kurs.
- Uli, die UniOS-Eule: auf „Heute“, in „Lernen“ und in leeren Notizen, mit Stimmung nach Tageszeit und Lernlage; Emoji an den Zählern auf „Heute“.
- PDF-Seitenzahl wird an Ort und Stelle bearbeitet; Taste G springt zur Seite.
- „Lernen“ aufgeräumt: keine doppelte Karteikarten-Karte, leere Lernblöcke ausgeblendet.
- Kleinere Korrekturen auf Kurse, Karteikarten, Studientag, Eingang, System und Noten.
- Termine: Die Liste zeigt nur noch kommende und laufende Termine; vergangene liegen hinter „Vergangene Termine“.
- Behoben: Der myCampus-Import las die Überschrift des Kommentarformulars („Neuen Kommentar hinzufügen“) als Termin. Solche Einträge entfernt der nächste Abgleich.
- Moodle-Seiten (wie „Tagebuch“) und Markdown-Dateien öffnen jetzt als lesbarer Text in UniOS statt nur zum Herunterladen; „Mitschrift dazu anlegen“ direkt dort.
- Behoben: Das „Mehr“-Menü in Kurslisten wurde von der Karte abgeschnitten.
- PDF-Suche: Strg/⌘+F öffnet sie, Enter und Umschalt+Enter springen zwischen Trefferseiten, ein Zähler zeigt die Position.
- Seitenübersicht: Miniaturen zeigen Suchtreffer und Markierungen pro Seite und bleiben beim Lesen unter der Leiste.
- Behoben: Suchauszüge zeigten Klammern der Volltextsuche (【…】).
- Pinch-Zoom im PDF läuft während der Geste als reine Bildschirm-Skalierung und ordnet die Seiten erst am Ende einmal neu an. Cmd/Strg `+`, `−` und `0` zoomen das PDF statt der ganzen App.
- „Zitiert in“: Das PDF zeigt pro Seite, welche Mitschriften diese Stelle zitieren. Ein Klick springt zur Seite oder öffnet die Notiz neben dem PDF.
- Cmd/Strg+Shift+B blendet die Mitschrift neben dem PDF ein und aus.
- Neutrales Farbschema: graue Seite, weiße bzw. anthrazitfarbene Arbeitsflächen, Farbe nur für Hauptaktion, Auswahl und Status. Schmale Scrollbalken in beiden Designs.
- Heute zeigt die Begrüßung als einzige Überschrift; im Split-View passt der Notiztitel ins Panel.
- Rund 500 Zeilen ungenutztes CSS, überschriebene Farbdefinitionen und tote Hilfsfunktionen entfernt.
- Ruhigeres Mitschreiben: eine statt zwei Editorleisten, die beim Lesen zurücktritt; LaTeX-Hilfe unter dem Text, Block-Werkzeuge in der Fußzeile, maßvollere Überschriften.
- Mitschrift neben dem PDF ohne Kartenrahmen und doppelte Kursangabe; kompakte Leiste in schmalen Spalten.
- Notizliste als ruhige Zeilen; kleinere Seitentitel auf allen Seiten; Eingang ohne zweite Großüberschrift.
- Ein Klick in eine gespeicherte Notiz öffnet den Editor; Links, Textauswahl und alte Versionen bleiben unberührt.
- Behoben: Nach „Zurück“ landete der Cursor im Editor am Textende statt an der zuletzt bearbeiteten Stelle.
- 59 ungenutzte Übersetzungsschlüssel und drei nur noch von Tests genutzte Funktionen entfernt.
- Behoben: Neuladen oder geteilte Links auf „Noten“ und den Fokus-Arbeitsbereich lieferten 404 statt der App.
- Fehlermeldungen zeigen nur noch den Text, ohne vorangestelltes „Error:“.
- Behoben: Der Download des KI-Pakets umging die Schreibsperre des Geräts.
- Ein Fehler beim Anlegen eines Semesters erscheint direkt am Formular.
- Behoben: Kurz nach dem Öffnen einer Seite wurde die Seitenleiste einmal ersetzt; ein dort geöffneter Dialog schloss sich wieder. Die Seite lädt jetzt parallel zum Start.
- Behoben: Auf dem Handy mit großer Schrift lagen die Kurseinstellungen außerhalb des Bildschirms; die Kopfzeile der Kursseite bricht jetzt um.
- KI-Schnittstellen prüfen Kursfreigaben für ganze Listen mit einer Datenbankabfrage statt einer pro Eintrag.

## 0.1.19 – Release-Vorbereitung (03.10.2026)

- Einstieg mit getrenntem Demo-Semester, echten Beispiel-PDFs und Lernkarten; eigene Hochschulverbindung bleibt getrennt.
- Rettungsmodus ohne Connectoren, Scheduler und Migrationen; begrenzte, geprüfte Datenbankkopie und verifizierter Export von Notizen/Originaldateien.
- Sichtbare Sicherung, tatsächlicher Datenbank-/Index-/Verbindungszustand und Diagnoseexport ohne Studieninhalte.
- Native Updateprüfung für Stable/Beta/Nightly mit Signatur, Mindestversion, Schema-Kompatibilität und frischer Sicherung. Öffentliche Kanäle werden erst nach Geräteabnahme freigegeben.
- Geführte Work-Freigabe, Import-Assistent für Markdown, Notizen-CSV und Dateien sowie Wege zu Anki/iCal. Nutzungszähler sind lokal und ausdrücklich freiwillig.
- Connector-Vorlagen, Beitrags-/Sicherheitsregeln, Hochschul-Kompatibilitätsmatrix und ehrliche Release-Abnahme.
- Release Lab mit synthetischen Prüfungen, separater Belegprüfung, Retrieval-Messung und geprüften Issue-Entwürfen. Kein öffentlicher Release und kein Ersatz für Tests auf frischen Geräten.

## Lesefluss und visuelle Überarbeitung (26.09.2026)

- Der PDF-Reader zeigt Seiten fortlaufend und lädt sichtbare Seiten nach Bedarf. Scrollen, Suche, Seitensprung, Zoom und Markierungen bleiben zusammen nutzbar.
- Die Startseite zeigt Fristen und neue Inhalte zuerst; Kurse erscheinen als kompakte Liste, und PDF-Dateinamen öffnen direkt den Reader.
- Im Kurs folgen Unterlagen, Aufgaben und Notizen vor Gruppeneinstellungen. Weitere Werkzeuge sind einklappbar; aus dem PDF kann eine Mitschrift mit richtigem Kursbezug angelegt werden.
- Die blauen Kleinüberschriften und großen Tageskacheln wurden entfernt. Heller und dunkler Modus verwenden ruhige Grauwerte und einen gedämpften Aktionsakzent.

## Neugestaltung des Studienraums (26.09.2026)

- Dunkle, feste Arbeitsleiste mit Kurszugriff; helle und dunkle Flächen in Blau, Schiefer und Papierweiß.
- Neue Tagesübersicht mit tatsächlichen Kennzahlen und direkten Wegen zu Kursen und Notizen.
- Zusammenhängende Notizansicht, ruhiger PDF-Arbeitsbereich und kompakter gegliederte Lernseite.
- Termine zeigen Fristen und Kalenderereignisse vor den Einstellungen der Datenquellen.
- Gestaltungsregeln, Tokens und eine interaktive Vorschau unter `docs/design/` dokumentiert.
- Die Seitenleiste hat jetzt aufklappbare Bereiche und Kursunterseiten. Breite und Sichtbarkeit lassen sich ändern und bleiben nach dem Neuladen erhalten.

## Arbeitsbereich und Wissensfunktionen (26.09.2026)

- Ruhigere Oberfläche in warmem Hell und Graphit-Dunkel mit Dokumentfokus, kompakter Seitenleiste und mobiler Vierer-Navigation.
- Versionierte Markdown-Notizen mit YAML-Metadaten, Editor, automatisch vorbereiteten Mitschriften für eindeutig benannte neue Vorlesungen, anklickbaren `[[Wikilinks]]` und erklärten lokalen Vorschlägen für verwandte Notizen.
- `Strg/⌘+K` durchsucht direkt Inhalte; PDF-Treffer öffnen die genannte Seite. Optional von Moodle gelieferte Forentexte sind nach Bereinigung auch lokal durchsuchbar. Termine haben Tabelle, Board, Zeitleiste und Kalender; ECTS erscheinen zusätzlich als Semestermatrix. Ein Zeitrechner zeigt Eingaben und Rechenweg.
- Eindeutige Fristdaten aus Unterlagen gelangen als Quellenbeleg in eine Freigabeliste. Der Kalender ändert sich erst nach Bestätigung. Installierte Hochschul-Konnektoren können einzeln aktiviert werden.

## 0.1.0 – Veröffentlichung vorbereitet

- Lokale Studienoberfläche mit Moodle-Abgleich, versionierten Unterlagen, Suche, PDF-Markierungen, Terminen, Projekten und Lernbereich.
- Integrierter Anki-Lernmodus mit `.apkg`-Import und -Export, Offline-Bewertungen und automatischem Snapshot vor Moduswechseln.
- Einrichtungsassistent und Installationsskripte für macOS und Windows; Moodle-Mobile-SSO kehrt über ein lokal registriertes URL-Schema zur App zurück.
- Lesende PRIMUSS- und mycampus-Connectoren bleiben auf geprüfte Hochschulprofile begrenzt. Für Coburg sind Prüfungs-, Noten-, Rückmelde- und Stundenplanfelder noch nicht fachlich abgenommen und deshalb nicht aktiviert.
- Statische Projektseite und ein automatisch erzeugtes Tutorial mit erfundenen Daten.

**Freigabestand:** Noch keine veröffentlichte Release-Kennung. Die Installation auf frischen Geräten, der echte automatische Moodle-Rückruf, die vollständige Phasenabnahme und die Prüfung der Designreferenzen vor öffentlicher Sichtbarkeit stehen aus. Maßgeblich sind [docs/PROGRESS.md](docs/PROGRESS.md) und [docs/PUBLISHING.md](docs/PUBLISHING.md).
