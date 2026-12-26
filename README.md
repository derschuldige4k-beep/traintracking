# TrainTracking

Selbst gehostete Web-App zum Erfassen und Auswerten eigener Zugfahrten – entstanden als Ersatz für
[travelynx](https://codeberg.org/derf/travelynx), für einen Benutzer auf dem eigenen Server.
Fahrplan- und Echtzeitdaten kommen von [Transitous](https://transitous.org/). Die App läuft als
Docker-Container und ist nur im eigenen Netz bzw. über Tailscale erreichbar.

Aktuelle Version: **1.7.1** – Änderungen stehen in [CHANGELOG.md](CHANGELOG.md).

<p align="center">
  <img src="docs/screenshots/start.png" width="250" alt="Startseite mit geplanter Fahrt, Entschädigungshinweis, Jahresrückblick und Favoriten">
  <img src="docs/screenshots/unterwegs.png" width="250" alt="Laufende Fahrt mit Fortschritt, nächstem Halt, Echtzeit-Stand und Anschlüssen">
  <img src="docs/screenshots/statistik.png" width="250" alt="Statistik mit Fahrten, Kilometern und Pünktlichkeit">
</p>

<sub>Alle Bilder zeigen erfundene Demo-Daten aus Köln. Karten und Betreiber-Icons fehlen in den Bildern, weil sie bei der Aufnahme nicht aus dem Internet geladen werden konnten; im Betrieb liegt unter den Strecken eine OpenStreetMap-Karte.</sub>

## Inhalt

- [Funktionen](#funktionen) · [Bilder](#bilder)
- [Inbetriebnahme](#inbetriebnahme) · [Konfiguration](#konfiguration) · [Updates](#updates)
- [Datensicherung](#datensicherung) · [Export und Import](#export-und-import) · [Daten auf dem Server](#daten-auf-dem-server)
- [Fehlersuche](#fehlersuche) · [Gut zu wissen](#gut-zu-wissen) · [Datenquellen und Lizenzen](#datenquellen-und-lizenzen)

## Funktionen

**Einchecken und unterwegs**
- Haltestellen in der Nähe (Standort) und Suche, Favoriten, zuletzt genutzte Haltestellen, Vorschläge für die nächste Fahrt anhand der eigenen Gewohnheiten
- Abfahrten mit Echtzeit, Gleis, Gleiswechsel und Ausfällen; öffnet bei „jetzt“, 30 Minuten zurück und voraus blätterbar, schwebender Knopf „Jetzt“; Filter nach Verkehrsmittel; Zeitauswahl
- Check-in mit Ausstieg; „Unterwegs“ mit Fortschritt, nächstem Halt, Ausstiegsgleis, Hinweisen zur Fahrt, selbst erfassten Zeiten („Jetzt abgefahren“) und Live-Karte
- Echtzeit wird vom Server laufend nachgezogen, auch bei geschlossener App; Anzeige „Echtzeit: vor X Min.“ mit Knopf „Aktualisieren“
- Anschlüsse am Ausstieg kurz vor der Ankunft, Umstieg mit einem Tipp
- Auschecken, Check-in rückgängig, automatisches Auschecken 30 Minuten nach Ankunft

**Fahrten**
- Liste nach Monaten, Details mit Strecke auf der Karte, Notizen, kleines Website-Icon des Betreibers
- Fahrten bearbeiten und nachtragen; Fahrtdetails mit aufklappbaren Zwischenhalten und Verspätung je Halt
- Übersichtskarte aller Fahrten, nach Jahr filterbar
- Geplante Fahrten aus einem DB-Ticket (PDF) mit direktem Check-in; das PDF wird nur im Browser gelesen, Name, Auftragsnummer und Preis verlassen das Gerät nicht

**Auswertung**
- Statistik: Fahrten, Kilometer, Zeit, Pünktlichkeit, Verspätungen, Verkehrsmittel, häufigste Linien, Halte und Strecken
- Kalender als Jahresraster (wie bei GitHub), jeder Tag nach Anzahl der Fahrten eingefärbt
- Jahresrückblick „Dein Jahr“ mit Karten zum Durchwischen und einem Bild zum Teilen oder Herunterladen
- Sammlung: Karte aller besuchten Bahnhöfe, Bundesländer, Staaten, Linien und 16 Abzeichen (teils in Stufen); Hinweis „Neuer Bahnhof!“ beim Einchecken

**Geld**
- Fahrgastrechte-Helfer: Fahrten ab 60 Minuten Verspätung, geschätzte Entschädigung, Frist, Angaben zum Abschreiben für das DB-Formular (abschicken musst du selbst)
- Deutschlandticket-Rechner: pro Monat die Einzelpreise der Nahverkehrsfahrten gegen den Ticketpreis, mit eigenen Streckenpreisen

**App und Einstellungen**
- Als App installierbar (PWA); Benachrichtigungen: Abfahrt geplanter Fahrten, Gleiswechsel, Ankunft in 5 Minuten, Entschädigung und Fristen
- Designs Windows 11, Metro und Frutiger Aero, jeweils hell, dunkel oder nach System
- Linienfarben je Zugart einstellbar; die Schrift auf dem Linienzeichen passt sich automatisch an
- Protokoll: Echtzeit-Änderungen, Check-ins, Benachrichtigungen, Sicherungen und Fehler, mit Filter, Suche und Download

**Daten**
- Import der travelynx-Historie (JSON-Export), Export als CSV oder JSON, Import aus eigenem Export
- Tägliche Datensicherung mit Aufbewahrung, zusätzlich vor jedem Import

**Sicherheit**
- Anmeldung mit Passwort, Zwei-Faktor (TOTP) mit Wiederherstellungscodes und Passkeys
- Sperre nach Fehlversuchen, Schutz vor fremden Formularen, strenge Content Security Policy
- Container schreibgeschützt, ohne Sonderrechte und ohne offenen Port

## Bilder

| | | |
|:-:|:-:|:-:|
| <img src="docs/screenshots/abfahrten.png" width="240" alt="Abfahrten Köln Hbf"><br>Abfahrten | <img src="docs/screenshots/fahrten.png" width="240" alt="Fahrtenliste"><br>Fahrten | <img src="docs/screenshots/fahrt.png" width="240" alt="Fahrtdetails mit Strecke"><br>Fahrtdetails |
| <img src="docs/screenshots/kalender.png" width="240" alt="Kalender als Jahresraster"><br>Kalender | <img src="docs/screenshots/rueckblick.png" width="240" alt="Jahresrückblick"><br>Jahresrückblick | <img src="docs/screenshots/karte.png" width="240" alt="Übersichtskarte aller Fahrten"><br>Karte |
| <img src="docs/screenshots/sammlung.png" width="240" alt="Sammlung mit Bahnhofskarte"><br>Sammlung | <img src="docs/screenshots/abzeichen.png" width="240" alt="Abzeichen"><br>Abzeichen | <img src="docs/screenshots/entschaedigung.png" width="240" alt="Fahrgastrechte-Helfer"><br>Entschädigung |
| <img src="docs/screenshots/deutschlandticket.png" width="240" alt="Deutschlandticket-Rechner"><br>Deutschlandticket | <img src="docs/screenshots/protokoll.png" width="240" alt="Protokoll mit Echtzeit-Änderungen"><br>Protokoll | <img src="docs/screenshots/linienfarben.png" width="240" alt="Einstellungen: Linienfarben je Zugart"><br>Linienfarben |
| <img src="docs/screenshots/design-metro.png" width="240" alt="Design Metro, dunkel"><br>Design Metro | <img src="docs/screenshots/design-aero.png" width="240" alt="Design Frutiger Aero, hell"><br>Design Frutiger Aero | |

## Inbetriebnahme

### Voraussetzungen

- Linux-Server mit Docker und Docker Compose
- ausgehender Internetzugang (Transitous, Kartenkacheln, Push-Dienste, Betreiber-Icons); eingehend wird nichts geöffnet
- ein externes Docker-Netzwerk `proxy-nw` (falls noch nicht vorhanden: `docker network create proxy-nw`)
- HTTPS unter einem festen Namen, entweder über **Tailscale** (empfohlen, siehe unten) oder über einen
  **Reverse Proxy** wie Nginx Proxy Manager. Passkeys, App-Installation und Benachrichtigungen funktionieren nur mit HTTPS.

### 1. Herunterladen und einrichten

Auf dem Server, z. B. in `/mnt/data/docker`:

```bash
git clone https://github.com/derschuldige4k-beep/traintracking.git
cd traintracking
cp .env.example .env
openssl rand -base64 24      # Ausgabe als SETUP_TOKEN in die .env eintragen
nano .env                    # ORIGIN auf die spätere Adresse setzen (siehe Schritt 2)
mkdir -p data && sudo chown 1000:1000 data
```

### 2. Zugriff festlegen

**Variante A – Tailscale (empfohlen):** Die App bekommt eine eigene Adresse im Tailnet,
`https://traintracking.<dein-tailnet>.ts.net`. Sie gilt zuhause und unterwegs gleich, ist nur im Tailnet erreichbar
(kein Funnel), und das Zertifikat stellt Tailscale aus.

Voraussetzung im Tailscale-Admin unter *DNS*: MagicDNS und HTTPS-Zertifikate sind aktiv. Dann einen Auth-Key erzeugen
(*Settings → Keys*, „nicht wiederverwendbar“ reicht) und eintragen:

```bash
cp tailscale/tailscale.env.example tailscale/tailscale.env
nano tailscale/tailscale.env        # TS_AUTHKEY eintragen
nano .env                           # COMPOSE_PROFILES=tailscale ergänzen, ORIGIN=https://traintracking.<dein-tailnet>.ts.net
```

Nach dem ersten Start im Tailscale-Admin beim Gerät „traintracking“ die Schlüssel-Ablaufzeit abschalten
(*Disable key expiry*), sonst fällt es nach einigen Monaten aus dem Tailnet. Der Auth-Key wird danach nicht mehr gebraucht
und kann aus `tailscale.env` gelöscht werden. Jedes Gerät, das die App nutzt, braucht Tailscale. Wer in der Tailscale-App
nur bestimmte Apps durch das VPN lässt, muss dort den Browser freigeben.

**Variante B – eigener Reverse Proxy:** Im Nginx Proxy Manager (oder einem anderen Proxy im Netzwerk `proxy-nw`) einen
Host für die eigene Domain anlegen: Ziel `http://traintracking:3000`, HTTPS erzwingen. Die App ist für den Betrieb im
eigenen Netz gedacht: Zugriff per Access List auf LAN bzw. VPN beschränken. `ORIGIN` in der `.env` auf diese Domain setzen.

### 3. Starten

```bash
docker compose up -d --build
docker compose logs -f traintracking      # mit Strg+C beenden
```

Beim ersten Start legt die App die Datenbank an (`Migration … eingespielt` im Log).

### 4. Ersteinrichtung

Die Adresse im Browser öffnen, den `SETUP_TOKEN` eingeben und den Benutzer anlegen. Danach ist die Ersteinrichtung gesperrt.
Unter **Einstellungen** dann:

1. **Zwei-Faktor** einrichten (Authenticator-App) und die Wiederherstellungscodes sicher aufbewahren
2. optional einen **Passkey** anlegen (Anmeldung per Fingerabdruck oder Gesichtserkennung)
3. **Benachrichtigungen** auf dem Handy einrichten und „Test“ drücken
4. optional die **travelynx-Historie** importieren (*Einstellungen → Import*, JSON-Export aus travelynx)

### 5. Als App installieren

Auf dem Handy in Chrome über das Menü ⋮ → **„App installieren“** bzw. „Zum Startbildschirm hinzufügen“.
Die App startet dann im Vollbild mit eigenem Icon, und Benachrichtigungen kommen zuverlässiger an.

## Konfiguration

Alle Einstellungen stehen in der `.env` (Vorlage: `.env.example`).

| Variable | Bedeutung |
|---|---|
| `ORIGIN` | Adresse der App, genau wie im Browser (ohne `/` am Ende). Pflicht; Passkeys gelten nur für diese Adresse. |
| `SETUP_TOKEN` | Einmaliger Code für die Ersteinrichtung, mindestens 16 Zeichen. |
| `SESSION_DAYS` | Wie lange eine Anmeldung gültig bleibt (Standard 30, verlängert sich bei Nutzung). |
| `COMPOSE_PROFILES` | `tailscale` startet den Tailscale-Container mit (Variante A). |
| `BACKUP_KEEP` | Anzahl aufbewahrter täglicher Sicherungen (Standard 14). |
| `BACKUP_DIR` | Anderer Ordner für Sicherungen im Container (Standard `/data/backups`). |
| `TILE_URL` | Quelle der Kartenkacheln (Standard OpenStreetMap). Der Server ruft sie ab und speichert sie zwischen. |
| `TRANSITOUS_URL` | Adresse der Fahrplanauskunft (Standard `https://api.transitous.org`). Nur für Tests ändern. |

## Updates

Auf dem Server im Ordner der App:

```bash
git pull
docker compose up -d --build
```

Datenbank (`data/`) und `.env` bleiben erhalten. Neue Datenbank-Änderungen spielt die App beim Start selbst ein.
Welche Version läuft, steht unten in den Einstellungen; Änderungen stehen in [CHANGELOG.md](CHANGELOG.md).

## Datensicherung

Alle Daten liegen in `data/traintracking.db`. Die App sichert sie selbst:

- **täglich ab 3:30 Uhr** (verpasste Sicherungen werden beim nächsten Start nachgeholt),
- **vor jedem Import** und vor „Import rückgängig“,
- auf Knopfdruck unter *Einstellungen → Datensicherung*.

Die Sicherungen landen gepackt in `data/backups/` (`traintracking-JJJJ-MM-TT-taeglich.db.gz`).
Aufbewahrt werden die letzten 14 täglichen, 10 manuellen und 5 Sicherungen vor Importen.
Vor dem Packen wird jede Kopie auf Fehler geprüft.

**Wichtig:** Die Sicherungen enthalten auch Passwort-Hash, Zwei-Faktor-Geheimnis, Passkeys und die Schlüssel für
Benachrichtigungen. Wie Passwörter behandeln. Und regelmäßig auf ein anderes Gerät kopieren – eine Sicherung auf
derselben Platte hilft nicht bei einem Plattendefekt.

### Wiederherstellen

Auf dem Server im Ordner der App (die aktuelle Datenbank wird dabei nur beiseitegelegt, nicht gelöscht):

```bash
docker compose stop traintracking
mkdir -p data/vor-wiederherstellung
mv data/traintracking.db* data/vor-wiederherstellung/
gunzip -c data/backups/traintracking-JJJJ-MM-TT-taeglich.db.gz > data/traintracking.db
sudo chown 1000:1000 data/traintracking.db
docker compose start traintracking
```

## Export und Import

Unter **Einstellungen → Daten** lassen sich alle Fahrten als **CSV** (für Excel/LibreOffice, Semikolon-getrennt) oder
als **JSON** herunterladen. Das JSON enthält zusätzlich Streckenverläufe, Favoriten, geplante Fahrten und den Stand der
Entschädigungen, aber keine Zugangsdaten.

Ein JSON-Export lässt sich unter **Einstellungen → Import → Aus TrainTracking-Export** wieder einlesen, z. B. in eine neue
Installation. Vorher legt die App automatisch eine Sicherung an; bereits vorhandene Fahrten werden übersprungen.
Die Exportdateien enthalten deine Reisedaten: nirgends öffentlich hochladen.

## Daten auf dem Server

Alles liegt im Ordner `data/` neben der `docker-compose.yml`:

| Pfad | Inhalt |
|---|---|
| `data/traintracking.db` | Datenbank: Fahrten, Einstellungen, Zugangsdaten |
| `data/backups/` | automatische Sicherungen (siehe oben) |
| `data/tiles/` | zwischengespeicherte Kartenkacheln, kann gefahrlos gelöscht werden |
| `data/icons/` | zwischengespeicherte Betreiber-Icons, kann gefahrlos gelöscht werden |
| `tailscale/state/` | Anmeldung des Tailscale-Containers (nur Variante A) |

## Fehlersuche

Erster Blick immer in **Einstellungen → System → Protokoll** oder auf dem Server in `docker compose logs traintracking`.

- **`.ts.net`-Adresse: „DNS_PROBE_FINISHED_NXDOMAIN“** – das Gerät fragt nicht den DNS von Tailscale. In der Tailscale-App „Tailscale-DNS verwenden“ einschalten; wer nur bestimmte Apps durch das VPN lässt, muss den Browser freigeben; in Chrome „Sicheres DNS“ bzw. in Android „Privates DNS“ auf automatisch stellen.
- **`.ts.net`-Adresse lädt nicht, im Log `CreateOrder: 403`** – das erste Zertifikat ist fehlgeschlagen (meist nur Timing). `docker restart traintracking-tailscale` und die Seite erneut aufrufen. Nicht ständig neu starten: Let's Encrypt sperrt nach mehreren Fehlversuchen für etwa eine Stunde.
- **Anmeldung oder Speichern tut nichts** – `ORIGIN` in der `.env` passt nicht zur Adresse im Browser.
- **Passkey funktioniert nach einem Adresswechsel nicht** – Passkeys gelten nur für die Adresse, unter der sie angelegt wurden. Mit Passwort und Code anmelden und den Passkey neu anlegen.
- **Benachrichtigungen kommen nicht** – unter *Einstellungen → Benachrichtigungen* „Test“ drücken. Kommt nichts an: Benachrichtigungen für Chrome bzw. die installierte App in den Android-Einstellungen erlauben und den Akku-Sparmodus für die App lockern.
- **Echtzeit wirkt veraltet** – „Echtzeit: vor X Min.“ in „Unterwegs“ zeigt, wann zuletzt abgefragt wurde; Änderungen stehen im Protokoll. Transitous kann ein bis zwei Minuten hinter dem DB Navigator liegen.
- **Kein Icon beim Betreiber** – das Icon kommt von der Website des Betreibers (fest hinterlegt, von Transitous mitgeliefert oder von dir eingetragen). Unter *Einstellungen → System → Betreiber-Icons* siehst du, welche Website die App nimmt, und kannst sie ändern. Findet weder die Website noch DuckDuckGo ein Icon, bleibt der Platz leer (im Protokoll: „kein Icon für … gefunden“, neuer Versuch nach 7 Tagen oder per „Icon neu laden“).

## Gut zu wissen

- **Echtzeit:** Transitous bekommt die Echtzeitdaten über den bundesweiten Datenaustausch. Sie können ein bis zwei Minuten
  hinter dem DB Navigator liegen.
- **Entschädigung:** Die App kennt einzelne Züge, keine Fahrkarten. Maßgeblich ist die Verspätung am Ziel der Fahrkarte;
  die Angaben sind deshalb eine Schätzung („möglich“).
- **Deutschlandticket-Rechner:** Ohne eingetragene Streckenpreise rechnet er mit einer einstellbaren Schätzung nach
  Kilometern. Fernverkehr zählt nicht mit.
- **Bundesländer und Staaten** ermittelt die App offline (Gemeindeschlüssel der Haltestelle bzw. Grenzen aus
  Natural Earth). Halte direkt an einer Grenze können vereinzelt dem Nachbarn zugeordnet sein.
- **Benachrichtigungen** laufen Ende-zu-Ende-verschlüsselt über den Push-Dienst des Browsers (bei Chrome: Google).
- **Betreiber-Icons:** Der Server ruft dafür die Website des Verkehrsunternehmens ab (nur das Icon, einmal, dann zwischengespeichert in `data/icons`). Klappt das nicht, fragt er den Icon-Dienst von DuckDuckGo (`icons.duckduckgo.com`); dabei wird nur die Domain des Betreibers übertragen. Im Repository liegen keine Logos.
- **Protokoll** in den Einstellungen: die letzten 2.000 Einträge seit dem letzten Start der App, nur im Arbeitsspeicher. Passwörter und Schlüssel stehen nie darin.

## Datenquellen und Lizenzen

- Fahrplan- und Echtzeitdaten: [Transitous](https://transitous.org/) und die dort genannten
  [Datenquellen](https://transitous.org/sources/). Transitous ist nur für nicht-kommerzielle, quelloffene Projekte
  gedacht; deshalb ist dieser Code öffentlich.
- Karten: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, dargestellt mit Leaflet
- Grenzen der Bundesländer und Staaten: [Natural Earth](https://www.naturalearthdata.com/) (gemeinfrei)

## Entwicklung

```bash
cd app
npm ci
npm run dev        # Entwicklungsserver
npm run check      # Typprüfung
npm run build      # Produktionsbau
```

## Lizenz

[AGPL-3.0](LICENSE)
