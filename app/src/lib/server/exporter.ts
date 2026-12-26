import { getDb } from './db.ts';
import { isoToBerlin } from '../berlin.ts';
import { listFavorites } from './favorites.ts';

/*
  Export der eigenen Daten – ohne Zugangsdaten (kein Passwort, kein 2FA, keine Passkeys, keine Sitzungen).
  JSON: vollständig und wieder importierbar. CSV: Fahrten für Excel/LibreOffice (Semikolon, Dezimalkomma, UTF-8 mit BOM).
*/

export const EXPORT_FORMAT = 'traintracking-export';
export const EXPORT_VERSION = 1;

const TRIP_COLUMNS = [
	'provider', 'trip_id', 'line', 'number', 'category', 'agency', 'direction',
	'from_stop_id', 'from_station_id', 'from_name', 'from_lat', 'from_lon', 'dep_scheduled', 'dep_actual', 'dep_track', 'dep_track_scheduled',
	'to_stop_id', 'to_station_id', 'to_name', 'to_lat', 'to_lon', 'arr_scheduled', 'arr_actual', 'arr_track', 'arr_track_scheduled',
	'distance_m', 'geometry', 'stops', 'note', 'auto_checkout', 'checked_in_at', 'checked_out_at', 'claim_status', 'claim_ticket', 'claim_price_cents'
] as const;

export function exportJson(userId: number) {
	const db = getDb();
	const trips = db.prepare(`SELECT ${TRIP_COLUMNS.join(', ')} FROM checkins WHERE user_id = ? AND status = 'fertig' ORDER BY dep_scheduled`).all(userId);
	const planned = db
		.prepare(`SELECT ref, label, seq, line, number, category, from_name, to_name, dep_scheduled, arr_scheduled, dep_track, arr_track, reservation, status FROM planned WHERE user_id = ? ORDER BY dep_scheduled, seq`)
		.all(userId);
	return {
		format: EXPORT_FORMAT,
		version: EXPORT_VERSION,
		exportedAt: new Date().toISOString(),
		trips,
		planned,
		favorites: listFavorites(userId)
	};
}

const CSV_HEAD = ['Datum', 'Linie', 'Zugnummer', 'Verkehrsmittel', 'Betreiber', 'Von', 'Nach', 'Abfahrt Plan', 'Abfahrt Ist', 'Ankunft Plan', 'Ankunft Ist', 'Gleis ab', 'Gleis an', 'Verspätung Ankunft (Min)', 'Strecke (km)', 'Notiz', 'Quelle'];

function cell(v: unknown): string {
	const s = v === null || v === undefined ? '' : String(v);
	// Formeln in Tabellenprogrammen verhindern (=, +, -, @ am Anfang) und Trennzeichen/Zeilenumbrüche maskieren
	const numeric = /^-?\d+(?:[.,]\d+)?$/.test(s);
	const safe = !numeric && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
	return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportCsv(userId: number): string {
	const rows = getDb()
		.prepare(`SELECT * FROM checkins WHERE user_id = ? AND status = 'fertig' ORDER BY dep_scheduled`)
		.all(userId) as Record<string, string | number | null>[];
	const t = (iso: unknown) => (typeof iso === 'string' ? isoToBerlin(iso).replace('T', ' ') : '');
	const delay = (s: unknown, a: unknown) =>
		typeof s === 'string' && typeof a === 'string' ? String(Math.floor(Date.parse(a) / 60000) - Math.floor(Date.parse(s) / 60000)) : '';
	const lines = [CSV_HEAD.join(';')];
	for (const r of rows) {
		lines.push(
			[
				t(r.dep_scheduled).slice(0, 10),
				r.line,
				r.number,
				r.category,
				r.agency,
				r.from_name,
				r.to_name,
				t(r.dep_scheduled),
				t(r.dep_actual),
				t(r.arr_scheduled),
				t(r.arr_actual),
				r.dep_track,
				r.arr_track,
				delay(r.arr_scheduled, r.arr_actual),
				r.distance_m ? (Number(r.distance_m) / 1000).toFixed(1).replace('.', ',') : '',
				r.note,
				r.provider
			]
				.map(cell)
				.join(';')
		);
	}
	return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
