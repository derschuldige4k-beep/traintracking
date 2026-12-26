import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DATABASE_PATH } from '$app/env/private';

// Datenbank-Migrationen: jede Stufe läuft genau einmal (gezählt über PRAGMA user_version).
// Neue Änderungen immer HINTEN anhängen, bestehende Einträge nie verändern.
const migrations: string[] = [
	// 1: Benutzer, Sitzungen, Einstellungen
	`
	CREATE TABLE users (
		id            INTEGER PRIMARY KEY,
		username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
		password_hash TEXT NOT NULL,
		created_at    INTEGER NOT NULL
	);
	CREATE TABLE sessions (
		id          TEXT PRIMARY KEY,           -- SHA-256 des Tokens, nie der Token selbst
		user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_at  INTEGER NOT NULL,
		expires_at  INTEGER NOT NULL,
		user_agent  TEXT
	);
	CREATE INDEX sessions_user ON sessions(user_id);
	CREATE TABLE settings (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		key     TEXT NOT NULL,
		value   TEXT NOT NULL,
		PRIMARY KEY (user_id, key)
	);
	`,
	// 2: Zwei-Faktor (TOTP), Wiederherstellungscodes, Anmelde-Zwischenschritt
	`
	ALTER TABLE users ADD COLUMN totp_secret TEXT;
	ALTER TABLE users ADD COLUMN totp_pending_secret TEXT;
	ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
	CREATE TABLE recovery_codes (
		id        INTEGER PRIMARY KEY,
		user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		code_hash TEXT NOT NULL,
		used_at   INTEGER
	);
	CREATE INDEX recovery_codes_user ON recovery_codes(user_id);
	CREATE TABLE login_challenges (
		id         TEXT PRIMARY KEY,            -- SHA-256 des Tokens
		user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL,
		attempts   INTEGER NOT NULL DEFAULT 0
	);
	`,
	// 3: Passkeys (WebAuthn)
	`
	ALTER TABLE users ADD COLUMN webauthn_user_id TEXT;
	CREATE TABLE passkeys (
		id           TEXT PRIMARY KEY,          -- Credential-ID (base64url)
		user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		public_key   BLOB NOT NULL,
		counter      INTEGER NOT NULL DEFAULT 0,
		transports   TEXT,
		name         TEXT NOT NULL,
		device_type  TEXT,
		backed_up    INTEGER NOT NULL DEFAULT 0,
		created_at   INTEGER NOT NULL,
		last_used_at INTEGER
	);
	CREATE INDEX passkeys_user ON passkeys(user_id);
	CREATE TABLE webauthn_challenges (
		id         TEXT PRIMARY KEY,            -- SHA-256 des Cookie-Tokens
		purpose    TEXT NOT NULL,               -- 'register' oder 'login'
		user_id    INTEGER,
		challenge  TEXT NOT NULL,
		expires_at INTEGER NOT NULL
	);
	`,
	// 4: Favoriten-Haltestellen
	`
	CREATE TABLE favorites (
		id         INTEGER PRIMARY KEY,
		user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		provider   TEXT NOT NULL DEFAULT 'transitous',
		stop_id    TEXT NOT NULL,
		name       TEXT NOT NULL,
		lat        REAL NOT NULL,
		lon        REAL NOT NULL,
		kind       TEXT NOT NULL DEFAULT 'zug',   -- 'zug' oder 'bus' (für das Symbol)
		sort       INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL,
		UNIQUE (user_id, provider, stop_id)
	);
	`,
	// 5: Check-ins (aktive und abgeschlossene Fahrten). Zeiten als ISO-Text in UTC.
	`
	CREATE TABLE checkins (
		id                  INTEGER PRIMARY KEY,
		user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		provider            TEXT NOT NULL DEFAULT 'transitous',
		status              TEXT NOT NULL CHECK (status IN ('aktiv', 'fertig')),
		trip_id             TEXT NOT NULL,
		line                TEXT NOT NULL,
		number              TEXT NOT NULL DEFAULT '',
		category            TEXT NOT NULL,
		agency              TEXT NOT NULL DEFAULT '',
		direction           TEXT NOT NULL DEFAULT '',
		from_stop_id        TEXT NOT NULL,
		from_name           TEXT NOT NULL,
		from_lat            REAL,
		from_lon            REAL,
		dep_scheduled       TEXT NOT NULL,
		dep_actual          TEXT,              -- NULL = keine Echtzeitdaten
		dep_track           TEXT,
		dep_track_scheduled TEXT,
		to_stop_id          TEXT,              -- NULL, solange kein Ausstieg gewählt ist
		to_name             TEXT,
		to_lat              REAL,
		to_lon              REAL,
		arr_scheduled       TEXT,
		arr_actual          TEXT,
		arr_track           TEXT,
		arr_track_scheduled TEXT,
		distance_m          INTEGER,
		note                TEXT NOT NULL DEFAULT '',
		auto_checkout       INTEGER NOT NULL DEFAULT 0,
		checked_in_at       INTEGER NOT NULL,
		checked_out_at      INTEGER,
		updated_at          INTEGER NOT NULL
	);
	CREATE UNIQUE INDEX checkins_one_active ON checkins (user_id) WHERE status = 'aktiv';
	CREATE INDEX checkins_user_dep ON checkins (user_id, dep_scheduled);
	`,
	// 6: Streckenverlauf (Google-Polyline, Genauigkeit 5). NULL = noch nicht versucht, '' = nicht verfügbar.
	`
	ALTER TABLE checkins ADD COLUMN geometry TEXT;
	`,
	// 7: Stations-Kennung (übergeordnete Haltestelle statt einzelner Bahnsteig) für Abfahrten und Vorschläge.
	`
	ALTER TABLE checkins ADD COLUMN from_station_id TEXT;
	ALTER TABLE checkins ADD COLUMN to_station_id TEXT;
	`,
	// 8: Geplante Fahrten (z. B. aus einem DB-Ticket). Keine Namen, Preise oder Auftragsnummern – nur ein Hash zur Duplikaterkennung.
	`
	CREATE TABLE planned (
		id            INTEGER PRIMARY KEY,
		user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		ref           TEXT NOT NULL,
		label         TEXT NOT NULL DEFAULT '',
		seq           INTEGER NOT NULL DEFAULT 0,
		line          TEXT NOT NULL,
		number        TEXT NOT NULL DEFAULT '',
		category      TEXT NOT NULL,
		from_name     TEXT NOT NULL,
		to_name       TEXT NOT NULL,
		dep_scheduled TEXT NOT NULL,
		arr_scheduled TEXT NOT NULL,
		dep_track     TEXT,
		arr_track     TEXT,
		reservation   TEXT NOT NULL DEFAULT '',
		status        TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'erledigt')),
		checkin_id    INTEGER REFERENCES checkins(id) ON DELETE SET NULL,
		created_at    INTEGER NOT NULL,
		UNIQUE (user_id, ref)
	);
	CREATE INDEX planned_user_dep ON planned (user_id, dep_scheduled);
	`,
	// 9: Fahrgastrechte je Fahrt: Status, Ticketart, Preis (Cent)
	`
	ALTER TABLE checkins ADD COLUMN claim_status TEXT;
	ALTER TABLE checkins ADD COLUMN claim_ticket TEXT;
	ALTER TABLE checkins ADD COLUMN claim_price_cents INTEGER;
	`,
	// 10: Streckenpreise (Deutschlandticket-Rechner), Push-Abos und Protokoll gesendeter Benachrichtigungen
	`
	CREATE TABLE route_prices (
		user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		a        TEXT NOT NULL,           -- Namenskern Halt 1 (alphabetisch kleiner)
		b        TEXT NOT NULL,           -- Namenskern Halt 2
		a_name   TEXT NOT NULL,
		b_name   TEXT NOT NULL,
		cents    INTEGER NOT NULL,
		PRIMARY KEY (user_id, a, b)
	);
	CREATE TABLE push_subscriptions (
		id          INTEGER PRIMARY KEY,
		user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		endpoint    TEXT NOT NULL UNIQUE,
		p256dh      TEXT NOT NULL,
		auth        TEXT NOT NULL,
		label       TEXT NOT NULL DEFAULT '',
		created_at  INTEGER NOT NULL,
		last_ok     INTEGER
	);
	CREATE TABLE app_kv (
		key    TEXT PRIMARY KEY,
		value  TEXT NOT NULL
	);
	CREATE TABLE notify_log (
		user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		key      TEXT NOT NULL,
		sent_at  INTEGER NOT NULL,
		PRIMARY KEY (user_id, key)
	);
	`,
	// 11: Zeitpunkt der letzten Echtzeit-Abfrage einer laufenden Fahrt (für „Stand“-Anzeige und Hintergrund-Aktualisierung)
	`
	ALTER TABLE checkins ADD COLUMN rt_at INTEGER;
	`,
	// 12: Website je Betreiber (aus Transitous gelernt), für die Betreiber-Icons
	`
	CREATE TABLE agency_sites (
		name     TEXT PRIMARY KEY,
		domain   TEXT NOT NULL,
		seen_at  INTEGER NOT NULL
	);
	`,
	// 13: Website eines Betreibers von Hand festlegen (wird nicht von Transitous überschrieben)
	`
	ALTER TABLE agency_sites ADD COLUMN manual INTEGER NOT NULL DEFAULT 0;
	`,
	// 14: Zwischenhalte zwischen Ein- und Ausstieg als JSON (siehe StoredStop). NULL = noch nicht versucht, '' = nicht verfügbar.
	`
	ALTER TABLE checkins ADD COLUMN stops TEXT;
	`,
	// 15: Abfahrt/Ankunft von Hand erfasst („Jetzt abgefahren“) – hat Vorrang vor der Echtzeit
	`
	ALTER TABLE checkins ADD COLUMN dep_manual INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE checkins ADD COLUMN arr_manual INTEGER NOT NULL DEFAULT 0;
	`
];

let db: Database.Database | null = null;

/** Öffnet die Datenbank beim ersten Zugriff und spielt fehlende Migrationen ein. */
export function getDb(): Database.Database {
	if (db) return db;

	const path = DATABASE_PATH;
	mkdirSync(dirname(path), { recursive: true });

	const conn = new Database(path);
	conn.pragma('journal_mode = WAL');
	conn.pragma('foreign_keys = ON');
	conn.pragma('busy_timeout = 5000');

	const current = conn.pragma('user_version', { simple: true }) as number;
	for (let i = current; i < migrations.length; i++) {
		conn.transaction(() => {
			conn.exec(migrations[i]);
			conn.pragma(`user_version = ${i + 1}`);
		})();
		console.log(`[db] Migration ${i + 1} eingespielt`);
	}

	db = conn;
	return db;
}
