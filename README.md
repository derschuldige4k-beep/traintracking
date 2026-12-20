# TrainTracking

Selbst gehostete Web-App zum Erfassen eigener Zugfahrten – gedacht als Ersatz für travelynx,
für einen einzelnen Benutzer auf dem eigenen Server.

**Stand:** Grundgerüst mit Login (Passwort, Zwei-Faktor per TOTP mit Wiederherstellungscodes, Passkeys),
Einstellungen (Design hell/dunkel/System). Haltestellen, Abfahrten und Check-in folgen.

Technik: SvelteKit 3, SQLite (better-sqlite3), Docker. Oberfläche im Windows-11-Stil.

## Voraussetzungen

- Docker mit Docker Compose
- Ein Reverse Proxy mit HTTPS (z. B. Nginx Proxy Manager) im externen Docker-Netzwerk `proxy-nw`
- Eine eigene (Sub-)Domain – Passkeys funktionieren nur über HTTPS unter einem festen Namen

## Installation

```bash
git clone https://github.com/derschuldige4k-beep/traintracking.git
cd traintracking
cp .env.example .env
openssl rand -base64 24      # Ausgabe als SETUP_TOKEN in die .env eintragen
nano .env                    # ORIGIN auf die eigene Adresse setzen
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d --build
docker compose logs -f
```

Im Reverse Proxy einen Host für die eigene Domain anlegen: Ziel `http://traintracking:3000`,
HTTPS erzwingen. Empfehlung: nur aus dem eigenen Netz bzw. VPN erreichbar machen (Access List).

Danach die Adresse im Browser öffnen, die Ersteinrichtung mit dem `SETUP_TOKEN` durchlaufen und den
Benutzer anlegen. Zwei-Faktor und Passkeys lassen sich anschließend in den Einstellungen einrichten.

## Updates

```bash
git pull
docker compose up -d --build
```

Die Datenbank in `data/` und die `.env` bleiben erhalten. Neue Datenbank-Änderungen werden beim Start
automatisch eingespielt (im Log: `Migration … eingespielt`).

## Zugriff über Tailscale (eine Adresse überall)

Statt über den Nginx Proxy Manager kann die App eine eigene Adresse im Tailnet bekommen: `https://traintracking.<dein-tailnet>.ts.net`. Sie funktioniert zuhause und unterwegs gleich, solange Tailscale auf dem Gerät an ist. Sie ist nur im Tailnet erreichbar, nicht aus dem Internet (kein Funnel); das Zertifikat stellt Tailscale aus.

Voraussetzung im Tailscale-Admin unter *DNS*: MagicDNS und HTTPS-Zertifikate sind aktiv.

Auf dem Server im App-Ordner:

```bash
cp tailscale/tailscale.env.example tailscale/tailscale.env
nano tailscale/tailscale.env        # TS_AUTHKEY eintragen
nano .env                           # COMPOSE_PROFILES=tailscale ergänzen, ORIGIN auf die ts.net-Adresse ändern
docker compose up -d --build
```

Danach im Tailscale-Admin beim neuen Gerät „traintracking“ die Schlüssel-Ablaufzeit abschalten (*Disable key expiry*), sonst fällt es nach einigen Monaten aus dem Tailnet. Der Auth-Key wird nach dem ersten Start nicht mehr gebraucht und kann aus `tailscale.env` gelöscht werden.

Wichtig beim Wechsel der Adresse:
- Formulare und Anmeldung funktionieren nur unter der Adresse in `ORIGIN`.
- Passkeys gelten nur für die Adresse, unter der sie angelegt wurden. Nach dem Wechsel einmal mit Passwort und Code anmelden, unter *Einstellungen → Passkeys* den alten löschen und einen neuen anlegen.
- Jedes Gerät, auch der PC zuhause, braucht dann Tailscale.

## Datensicherung

Alle Daten liegen in `data/traintracking.db`. Die App sichert sie selbst:

- **täglich ab 3:30 Uhr** (verpasste Sicherungen werden beim nächsten Start nachgeholt),
- **vor jedem Import** und vor „Import rückgängig“,
- auf Knopfdruck unter *Einstellungen → Datensicherung*.

Die Sicherungen landen gepackt in `data/backups/` (`traintracking-JJJJ-MM-TT-taeglich.db.gz`).
Aufbewahrt werden die letzten 14 täglichen, 10 manuellen und 5 Sicherungen vor Importen.
Vor dem Packen wird jede Kopie auf Fehler geprüft.

Optional in `.env`: `BACKUP_KEEP` (Anzahl täglicher Sicherungen) und `BACKUP_DIR` (anderer Ordner im Container).

**Wichtig:** Die Sicherungen enthalten auch Passwort-Hash, Zwei-Faktor-Geheimnis und Passkeys.
Wie Passwörter behandeln. Und regelmäßig auf ein anderes Gerät kopieren – eine Sicherung auf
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

Unter **Einstellungen → Daten** lassen sich alle Fahrten als **CSV** (für Excel/LibreOffice, Semikolon-getrennt) oder als **JSON** herunterladen. Das JSON enthält zusätzlich Streckenverläufe, Favoriten, geplante Fahrten und den Stand der Entschädigungen – aber keine Zugangsdaten (Passwort, TOTP, Passkeys).

Ein JSON-Export lässt sich unter **Einstellungen → Import → Aus TrainTracking-Export** wieder einlesen, z. B. in eine neue Installation. Vorher legt die App automatisch eine Sicherung an; bereits vorhandene Fahrten werden übersprungen.

Die Exportdateien enthalten deine Reisedaten. Bewahre sie entsprechend auf und lade sie nirgends öffentlich hoch.

## Fahrgastrechte

Bahnfahrten mit 60 Minuten oder mehr Verspätung bei Ankunft erscheinen unter **Fahrten → Entschädigung möglich**. Die App schätzt den Betrag (25 % bzw. 50 % des Fahrpreises oder die Pauschale für Zeitkarten), erinnert an die Frist von 3 Monaten und bereitet die Angaben zum Abschreiben vor. Den Antrag stellst du selbst bei der DB. Die Schätzung ist unverbindlich: Maßgeblich ist die Verspätung am Ziel deiner Fahrkarte.

## Anschlüsse und Sammlung

- **Anschlüsse:** In „Unterwegs“ erscheinen ab 30 Minuten vor der Ankunft die Abfahrten am Ausstieg mit Gleis und Umstiegszeit. Ein Tipp beendet die laufende Fahrt und checkt dich in den Anschluss ein.
- **Kalender** (Fahrten → Statistik): Jahresraster wie bei GitHub, jeder Tag nach Anzahl der Fahrten eingefärbt; ein Tipp zeigt die Fahrten des Tages.
- **Sammlung** (Fahrten → Statistik → Sammlung): Karte aller besuchten Bahnhöfe, Zähler für Bahnhöfe, Bundesländer, Staaten und Linien sowie Abzeichen. Beim Einchecken an einem neuen Bahnhof gibt es einen Hinweis.
- Bundesland und Staat ermittelt die App offline: bei deutschen Haltestellen-Kennungen über den Gemeindeschlüssel, sonst über die Grenzen aus [Natural Earth](https://www.naturalearthdata.com/) (gemeinfrei). Es werden dafür keine Daten verschickt.

## Als App installieren und Benachrichtigungen

TrainTracking lässt sich über das Browser-Menü als App installieren (Chrome: ⋮ → „App installieren“). Unter **Einstellungen → Benachrichtigungen** richtest du das Gerät ein und wählst, worüber du informiert werden willst:

- Abfahrt geplanter Fahrten (10 Minuten vorher, mit Gleis und Verspätung)
- Gleiswechsel bei Ein- und Ausstieg der laufenden Fahrt
- Ankunft in 5 Minuten, mit Link zu den Anschlüssen
- Entschädigung möglich und Erinnerung eine Woche vor Ablauf der Frist

Die Nachrichten gehen Ende-zu-Ende-verschlüsselt über den Push-Dienst des Browsers (bei Chrome: Google). Der Server braucht dafür ausgehenden Internetzugang, aber keinen eingehenden. Die Schlüssel dafür erzeugt die App selbst und speichert sie in der Datenbank.

## Deutschlandticket-Rechner

Unter **Fahrten → Statistik → Lohnt sich mein Deutschlandticket?** vergleicht die App pro Monat die Einzelpreise deiner Nahverkehrsfahrten mit dem Ticketpreis. Preise kommen aus dem Entschädigungs-Helfer, aus selbst eingetragenen Streckenpreisen oder aus einer groben Schätzung nach Entfernung (einstellbar). Fernverkehr zählt nicht mit.

## Lizenz

GNU Affero General Public License v3.0 – siehe `LICENSE`.
