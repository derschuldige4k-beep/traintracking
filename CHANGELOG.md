# Änderungen

## 1.1.0 – 24.12.2026

- **Abfahrten:** Die Liste springt beim Öffnen zuverlässig zu den Abfahrten ab jetzt (bisher setzte der Seitenwechsel die Position wieder nach oben). Neuer schwebender Knopf „Jetzt“, sobald die aktuelle Uhrzeit aus dem Bild gescrollt ist.
- **Protokoll** unter *Einstellungen → System*: was die App gerade tut (Echtzeit-Änderungen der laufenden Fahrt, Check-ins, Benachrichtigungen, Sicherungen, Fehler), mit Filter, Suche, Live-Aktualisierung und Download als Textdatei.

## 1.0.1 – 21.12.2026

- **Echtzeit bleibt aktuell:** Der Server holt für eine laufende Fahrt selbst regelmäßig die Echtzeit, auch wenn die App geschlossen ist (rund um Abfahrt und Ankunft jede Minute, sonst alle 3 Minuten). Bisher geschah das nur, solange „Unterwegs“ offen war.
- „Unterwegs“ lädt alle 30 Sekunden und sofort beim Zurückwechseln in die App neu; alle anderen Seiten nach mehr als 20 Sekunden Abwesenheit.
- Anzeige „Echtzeit: vor X Min.“ mit Knopf „Aktualisieren“; ab 5 Minuten Alter farbig hervorgehoben.

## 1.0.0 – 20.12.2026

Erste vollständige Version als Ersatz für travelynx.

- **Einchecken:** Haltestellen in der Nähe und Suche, Abfahrten mit Echtzeit, Check-in mit Ausstieg, „Unterwegs“ mit nächstem Halt und Gleis, Auschecken, Rückgängig, automatisches Auschecken 30 Minuten nach Ankunft
- **Anschlüsse:** Abfahrten am Ausstieg kurz vor der Ankunft, Umstieg mit einem Tipp
- **Fahrten:** Liste, Details, bearbeiten, nachtragen, Notizen, Karte (Übersicht, Details, live)
- **Planen:** DB-Ticket (PDF) importieren, geplante Fahrten mit direktem Check-in
- **Auswertung:** Statistik, Kalender (Jahresraster), Jahresrückblick mit Bild, Sammlung mit Bahnhofskarte, Bundesländern, Linien und Abzeichen
- **Geld:** Fahrgastrechte-Helfer (Entschädigung, Frist, Angaben fürs DB-Formular), Deutschlandticket-Rechner
- **Daten:** travelynx-Import, Export als CSV/JSON, Import aus eigenem Export, tägliche Datensicherung
- **App:** installierbar, Benachrichtigungen (Abfahrt, Gleiswechsel, Ankunft, Entschädigung), Designs Windows 11, Metro und Frutiger Aero, jeweils hell/dunkel
- **Sicherheit:** Passwort, TOTP, Passkeys, Sperre nach Fehlversuchen, Zugriff nur im LAN bzw. über Tailscale
