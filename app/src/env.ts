import { defineEnvVars } from '@sveltejs/kit/env';

// Alle Umgebungsvariablen der App an einer Stelle. Ungültige Werte fallen beim Start auf.
export const variables = defineEnvVars({
	DATABASE_PATH: {
		description: 'Pfad zur SQLite-Datenbank',
		schema: (v) => v || './data/traintracking.db'
	},
	ORIGIN: {
		description: 'Adresse der App im Browser, z. B. https://traintracking.example.com',
		schema: (v) => (v ?? '').replace(/\/+$/, '')
	},
	SETUP_TOKEN: {
		description: 'Einmaliger Code für die Ersteinrichtung (mind. 16 Zeichen)',
		schema: (v) => v ?? ''
	},
	TRANSITOUS_URL: {
		description: 'Adresse der Fahrplan-Schnittstelle (Transitous oder eigene MOTIS-Instanz)',
		schema: (v) => (v || 'https://api.transitous.org').replace(/\/+$/, '')
	},
	TILE_URL: {
		description: 'Vorlage für Kartenkacheln, die der Server abruft und zwischenspeichert ({z}/{x}/{y})',
		schema: (v) => v || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
	},
	BACKUP_DIR: {
		description: 'Ordner für automatische Sicherungen (leer = <Datenbank-Ordner>/backups)',
		schema: (v) => v ?? ''
	},
	BACKUP_KEEP: {
		description: 'Anzahl aufbewahrter täglicher Sicherungen (1–365)',
		schema: (v) => {
			if (v === undefined || v === '') return 14;
			const n = Number(v);
			if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('BACKUP_KEEP muss eine ganze Zahl von 1 bis 365 sein');
			return n;
		}
	},
	SESSION_DAYS: {
		description: 'Gültigkeit einer Anmeldung in Tagen (1–365)',
		schema: (v) => {
			if (v === undefined || v === '') return 30;
			const n = Number(v);
			if (!Number.isInteger(n) || n < 1 || n > 365) throw new Error('SESSION_DAYS muss eine ganze Zahl von 1 bis 365 sein');
			return n;
		}
	}
});
