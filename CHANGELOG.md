# Änderungen

## 1.7.1 – 26.12.2026

- „Zeit selbst erfassen“ in „Unterwegs“ ist jetzt eingeklappt, damit der Bildschirm übersichtlich bleibt. Selbst erfasste Zeiten stehen auch im eingeklappten Zustand da („Selbst erfasst: Abfahrt 20:07“).

## 1.7.0 – 26.12.2026

- **Abfahrt und Ankunft selbst erfassen:** In „Unterwegs“ gibt es unter der Fahrt „Jetzt abgefahren“ und „Jetzt angekommen“ (übernimmt die aktuelle Uhrzeit) oder eine Uhrzeit zum Eintragen. Selbst erfasste Zeiten sind mit „von dir“ markiert, haben Vorrang vor der Echtzeit und zählen in der Statistik; „Echtzeit“ setzt sie zurück. Beim Wechsel des Ausstiegs gilt für die Ankunft wieder die Echtzeit.

## 1.6.0 – 26.12.2026

- **Zwischenhalte bei gespeicherten Fahrten:** In den Fahrtdetails lassen sich die Halte zwischen Ein- und Ausstieg aufklappen, mit Plan- und tatsächlicher Zeit (Verspätung je Halt), Gleis und Ausfällen. Sie werden ab jetzt bei jeder Fahrt mitgespeichert und während der Fahrt mit der Echtzeit aktualisiert. Für ältere Fahrten lädt die App sie beim Öffnen nach, solange Transitous die Fahrt noch kennt (meist nur wenige Tage, dann oft ohne Echtzeit). Der JSON-Export enthält die Zwischenhalte.

## 1.5.0 – 26.12.2026

- **Hinweise zur Fahrt in „Unterwegs“:** Liefert Transitous Meldungen zum Zug (z. B. Störungen, Fahrradmitnahme, fehlende 1. Klasse), stehen sie in einem eigenen Kasten unter der Fahrt; Details klappen per Tipp auf. Meldungen zu einzelnen Halten erscheinen nur, wenn sie zwischen Einstieg und Ausstieg liegen. Jede neue Meldung steht einmal im Protokoll (`[meldung]`). Welche Meldungen es gibt, hängt von den Daten der Verkehrsunternehmen ab; ohne Meldungen bleibt der Kasten weg.

## 1.4.0 – 26.12.2026

- **„Unterwegs“ zeigt alle weiteren Halte:** Die Halteliste endet nicht mehr am gewählten Ausstieg, sondern reicht bis zum Endhalt der Fahrt. Der Ausstieg bleibt blau markiert, die Halte danach sind zurückhaltender dargestellt (graue Schrift, gestrichelte Linie). Karte und Fortschritt enden weiterhin am Ausstieg.

## 1.3.0 – 24.12.2026

- **Betreiber-Icons zuverlässiger:** Kommt der Server nicht direkt an das Icon einer Website (bahn.de z. B. sperrt Server), holt er es über den Icon-Dienst von DuckDuckGo; dorthin geht nur die Domain. Frühere „kein Icon gefunden“-Ergebnisse werden nach dem Update neu versucht.
- Für verbreitete Betreiber ist die Website fest hinterlegt (DB, Arverio, AVG, SWEG, National Express).
- Neue Seite *Einstellungen → System → Betreiber-Icons*: alle Betreiber aus deinen Fahrten mit Icon, Anzahl der Fahrten und erkannter Website. Die Website lässt sich je Betreiber selbst eintragen, korrigieren oder entfernen, das Icon neu laden.

## 1.2.1 – 24.12.2026

- Statistik: Der Hinweis zur Pünktlichkeit war missverständlich. Gezählt werden alle Fahrten mit tatsächlicher Ankunftszeit, egal ob aus der Echtzeit oder von Hand eingetragen; das war schon immer so. Neu steht dabei, wie viele Fahrten keine Ankunftszeit haben und deshalb nicht mitzählen.
- Fahrtdetails: Statt „keine Echtzeitdaten“ steht bei fehlender Ankunftszeit jetzt, dass man sie über „Bearbeiten“ nachtragen kann.

## 1.2.0 – 24.12.2026

- **Betreiber-Icons:** kleines Website-Icon des Verkehrsunternehmens bei Abfahrten, in „Unterwegs“, beim Einchecken, in der Fahrtenliste und in den Fahrtdetails. Die Website eines Betreibers lernt die App aus den Transitous-Daten; so bekommen auch ältere Fahrten desselben Betreibers ein Icon. Der Server holt jedes Icon einmal ab und speichert es in `data/icons`. Im Repository liegen keine Logos.
- **Linienfarben** unter *Einstellungen → Darstellung*: eigene Farbe je Zugart (Fernverkehr, RE, RB/MEX/IRE, S-Bahn, U-/Stadtbahn, Straßenbahn, Bus, Sonstige), mit Vorschau und Zurücksetzen. Die Schrift auf dem Linienzeichen passt sich automatisch an; die Farben gelten auch für Strecken auf den Karten und im Jahresrückblick.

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
