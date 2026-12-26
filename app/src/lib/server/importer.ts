import { getDb } from './db.ts';
import { decodePolyline } from '../polyline.ts';
import type { ImportTrip } from '../import/types.ts';
import { EDIT_CATEGORIES } from './trips.ts';
import { sanitizeStops } from '../via.ts';

/*
  Import aus anderen Apps (bisher travelynx). Der Browser liefert bereits umgerechnete Fahrten;
  hier wird jede einzelne geprüft, weil dem Inhalt nicht blind vertraut werden darf.
*/

export const IMPORT_PROVIDERS = ['travelynx'] as const;
export type ImportProvider = (typeof IMPORT_PROVIDERS)[number];

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optStr = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const coord = (v: unknown, lim: number) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
const time = (v: unknown) => {
	if (typeof v !== 'string' || v.length > 40) return null;
	const t = Date.parse(v);
	return Number.isFinite(t) && t > Date.UTC(1990, 0, 1) && t < Date.now() + 2 * 86400000 ? new Date(t).toISOString() : null;
};

export function validateImportTrip(x: unknown): ImportTrip | null {
	if (!x || typeof x !== 'object') return null;
	const r = x as Record<string, unknown>;
	const ext = str(r.ext_id, 40);
	const line = str(r.line, 40);
	const from = str(r.from_name, 120);
	const to = str(r.to_name, 120);
	const ds = time(r.dep_scheduled);
	const as = time(r.arr_scheduled);
	const category = str(r.category, 10);
	if (!ext || !line || !from || !to || !ds || !as || !(EDIT_CATEGORIES as readonly string[]).includes(category)) return null;
	const span = Date.parse(as) - Date.parse(ds);
	if (span < 0 || span > 48 * 3600000) return null;

	let geometry = typeof r.geometry === 'string' && r.geometry.length <= 40000 ? r.geometry : null;
	if (geometry) {
		try {
			const pts = decodePolyline(geometry);
			if (pts.length < 2 || pts.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180)) geometry = null;
		} catch {
			geometry = null;
		}
	}
	const dist = typeof r.distance_m === 'number' && Number.isFinite(r.distance_m) && r.distance_m >= 0 && r.distance_m <= 5_000_000 ? Math.round(r.distance_m) : null;

	return {
		ext_id: ext,
		line,
		number: str(r.number, 20),
		category,
		agency: str(r.agency, 80),
		direction: str(r.direction, 120) || to,
		from_name: from,
		to_name: to,
		from_lat: coord(r.from_lat, 90),
		from_lon: coord(r.from_lon, 180),
		to_lat: coord(r.to_lat, 90),
		to_lon: coord(r.to_lon, 180),
		dep_scheduled: ds,
		dep_actual: time(r.dep_actual),
		arr_scheduled: as,
		arr_actual: time(r.arr_actual),
		dep_track: optStr(r.dep_track, 10),
		arr_track: optStr(r.arr_track, 10),
		distance_m: dist,
		geometry,
		note: str(r.note, 1000)
	};
}

const near = (aLat: number | null, aLon: number | null, bLat: number | null, bLon: number | null) =>
	aLat == null || aLon == null || bLat == null || bLon == null || Math.abs(aLat - bLat) < 0.01 && Math.abs(aLon - bLon) < 0.015; // ~1 km

/** Speichert geprüfte Fahrten. Überspringt bereits importierte und solche, die es schon gibt (gleiche Abfahrt ±3 Min. am selben Ort). */
export function importTrips(userId: number, provider: ImportProvider, raw: unknown[]): { imported: number; duplicates: number; invalid: number } {
	const db = getDb();
	const byExt = db.prepare(`SELECT 1 FROM checkins WHERE user_id = ? AND trip_id = ?`);
	const around = db.prepare(
		`SELECT from_name, from_lat, from_lon, line FROM checkins WHERE user_id = ? AND status = 'fertig' AND dep_scheduled BETWEEN ? AND ?`
	);
	const insert = db.prepare(
		`INSERT INTO checkins (user_id, provider, status, trip_id, line, number, category, agency, direction,
			from_stop_id, from_name, from_lat, from_lon, dep_scheduled, dep_actual, dep_track,
			to_stop_id, to_name, to_lat, to_lon, arr_scheduled, arr_actual, arr_track,
			distance_m, geometry, note, checked_in_at, checked_out_at, updated_at)
		 VALUES (?, ?, 'fertig', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	);
	let imported = 0;
	let duplicates = 0;
	let invalid = 0;
	db.transaction(() => {
		for (const x of raw) {
			const t = validateImportTrip(x);
			if (!t) {
				invalid++;
				continue;
			}
			const tripId = `${provider}:${t.ext_id}`;
			if (byExt.get(userId, tripId)) {
				duplicates++;
				continue;
			}
			const dep = Date.parse(t.dep_scheduled);
			const others = around.all(userId, new Date(dep - 180000).toISOString(), new Date(dep + 180000).toISOString()) as {
				from_name: string;
				from_lat: number | null;
				from_lon: number | null;
				line: string;
			}[];
			if (others.some((o) => near(o.from_lat, o.from_lon, t.from_lat, t.from_lon))) {
				duplicates++;
				continue;
			}
			const now = Date.now();
			insert.run(
				userId, provider, tripId, t.line, t.number, t.category, t.agency, t.direction,
				`${provider}:${t.from_name}`, t.from_name, t.from_lat, t.from_lon, t.dep_scheduled, t.dep_actual, t.dep_track,
				`${provider}:${t.to_name}`, t.to_name, t.to_lat, t.to_lon, t.arr_scheduled, t.arr_actual, t.arr_track,
				t.distance_m, t.geometry ?? '', t.note, now, now, now
			);
			imported++;
		}
	})();
	return { imported, duplicates, invalid };
}

export function importedCount(userId: number, provider: ImportProvider): number {
	return (getDb().prepare(`SELECT COUNT(*) AS n FROM checkins WHERE user_id = ? AND provider = ?`).get(userId, provider) as { n: number }).n;
}

/** Entfernt alle Fahrten aus diesem Import (andere Fahrten bleiben unberührt). */
export function removeImported(userId: number, provider: ImportProvider): number {
	return getDb().prepare(`DELETE FROM checkins WHERE user_id = ? AND provider = ?`).run(userId, provider).changes;
}

// ---------- Import aus dem eigenen TrainTracking-Export ----------

const PROVIDERS_OK = new Set(['transitous', 'travelynx', 'manuell']);
const CLAIM_STATUS = new Set(['offen', 'eingereicht', 'ausgezahlt', 'ignoriert']);
const CLAIM_TICKETS = new Set(['einzel', 'zeitkarte-nah', 'zeitkarte-nah-1', 'zeitkarte-fern', 'zeitkarte-fern-1', 'bc100', 'bc100-1']);

/** Importiert Fahrten aus dem eigenen JSON-Export. Behält Quelle, Kennungen und Streckenverlauf. */
export function importOwnTrips(userId: number, raw: unknown[]): { imported: number; duplicates: number; invalid: number } {
	const db = getDb();
	const byTripId = db.prepare(`SELECT 1 FROM checkins WHERE user_id = ? AND trip_id = ? AND dep_scheduled = ?`);
	const around = db.prepare(`SELECT from_lat, from_lon FROM checkins WHERE user_id = ? AND status = 'fertig' AND dep_scheduled BETWEEN ? AND ?`);
	const insert = db.prepare(
		`INSERT INTO checkins (user_id, provider, status, trip_id, line, number, category, agency, direction,
			from_stop_id, from_station_id, from_name, from_lat, from_lon, dep_scheduled, dep_actual, dep_track, dep_track_scheduled,
			to_stop_id, to_station_id, to_name, to_lat, to_lon, arr_scheduled, arr_actual, arr_track, arr_track_scheduled,
			distance_m, geometry, stops, note, auto_checkout, checked_in_at, checked_out_at, updated_at, claim_status, claim_ticket, claim_price_cents)
		 VALUES (?, ?, 'fertig', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	);
	let imported = 0;
	let duplicates = 0;
	let invalid = 0;
	db.transaction(() => {
		for (const x of raw) {
			if (!x || typeof x !== 'object') {
				invalid++;
				continue;
			}
			const r = x as Record<string, unknown>;
			const tripId = str(r.trip_id, 400);
			// Grundfelder mit derselben Prüfung wie beim travelynx-Import
			const t = validateImportTrip({ ...r, ext_id: tripId.slice(0, 40) || 'x' });
			const provider = str(r.provider, 20);
			if (!t || !tripId || !PROVIDERS_OK.has(provider)) {
				invalid++;
				continue;
			}
			if (byTripId.get(userId, tripId, t.dep_scheduled)) {
				duplicates++;
				continue;
			}
			const dep = Date.parse(t.dep_scheduled);
			const others = around.all(userId, new Date(dep - 180000).toISOString(), new Date(dep + 180000).toISOString()) as { from_lat: number | null; from_lon: number | null }[];
			if (others.some((o) => near(o.from_lat, o.from_lon, t.from_lat, t.from_lon))) {
				duplicates++;
				continue;
			}
			const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
			const now = Date.now();
			insert.run(
				userId, provider, tripId, t.line, t.number, t.category, t.agency, t.direction,
				str(r.from_stop_id, 400) || `${provider}:${t.from_name}`, optStr(r.from_station_id, 400), t.from_name, t.from_lat, t.from_lon,
				t.dep_scheduled, t.dep_actual, t.dep_track, optStr(r.dep_track_scheduled, 10),
				str(r.to_stop_id, 400) || `${provider}:${t.to_name}`, optStr(r.to_station_id, 400), t.to_name, t.to_lat, t.to_lon,
				t.arr_scheduled, t.arr_actual, t.arr_track, optStr(r.arr_track_scheduled, 10),
				t.distance_m, t.geometry ?? '', provider === 'transitous' ? sanitizeStops(r.stops) : '', t.note, r.auto_checkout === 1 ? 1 : 0,
				int(r.checked_in_at, 9e15) ?? now, int(r.checked_out_at, 9e15) ?? now, now,
				CLAIM_STATUS.has(str(r.claim_status, 20)) ? str(r.claim_status, 20) : null,
				CLAIM_TICKETS.has(str(r.claim_ticket, 20)) ? str(r.claim_ticket, 20) : null,
				int(r.claim_price_cents, 10_000_00)
			);
			imported++;
		}
	})();
	return { imported, duplicates, invalid };
}
