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

## Datensicherung

Alle Daten liegen in `data/traintracking.db`. Sicherungen davon wie Passwörter behandeln:
sie enthalten u. a. das Zwei-Faktor-Geheimnis.

## Lizenz

GNU Affero General Public License v3.0 – siehe `LICENSE`.
