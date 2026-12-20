import { getDb } from './db.ts';
import type { CheckinRow } from './checkins.ts';
import { randomUUID } from 'node:crypto';
import { berlinToIso, isoToBerlin } from '../berlin.ts';

/*
  Abgeschlossene Fahrten: Liste nach Jahr, Einzelansicht, Notiz, Löschen und Statistik.
  Jahresgrenzen gelten in deutscher Zeit.
*/

export type Trip = CheckinRow & { provider: string; from_lat: number | null; from_lon: number | null; to_lat: number | null; to_lon: number | null };

/** UTC-Zeitpunkt von „1. Januar 0:00 Uhr“ in deutscher Zeit (dort gilt dann immer Winterzeit, UTC+1). */
const yearStart = (y: number) => new Date(Date.UTC(y, 0, 1, -1)).toISOString();

export function tripYears(userId: number): number[] {
	const rows = getDb().prepare(`SELECT dep_scheduled FROM checkins WHERE user_id = ? AND status = 'fertig'`).all(userId) as { dep_scheduled: string }[];
	const years = new Set(rows.map((r) => berlinYear(r.dep_scheduled)));
	return [...years].sort((a, b) => b - a);
}

export function berlinYear(iso: string): number {
	return Number(new Intl.DateTimeFormat('de-DE', { year: 'numeric', timeZone: 'Europe/Berlin' }).format(new Date(iso)));
}

export function listTrips(userId: number, year: number | null): Trip[] {
	if (year === null)
		return getDb().prepare(`SELECT * FROM checkins WHERE user_id = ? AND status = 'fertig' ORDER BY dep_scheduled DESC`).all(userId) as Trip[];
	return getDb()
		.prepare(`SELECT * FROM checkins WHERE user_id = ? AND status = 'fertig' AND dep_scheduled >= ? AND dep_scheduled < ? ORDER BY dep_scheduled DESC`)
		.all(userId, yearStart(year), yearStart(year + 1)) as Trip[];
}

export function getTrip(userId: number, id: number): Trip | null {
	return (getDb().prepare(`SELECT * FROM checkins WHERE user_id = ? AND id = ? AND status = 'fertig'`).get(userId, id) as Trip | undefined) ?? null;
}

export function updateTripNote(userId: number, id: number, note: string): boolean {
	return getDb().prepare(`UPDATE checkins SET note = ?, updated_at = ? WHERE user_id = ? AND id = ? AND status = 'fertig'`).run(note.slice(0, 1000), Date.now(), userId, id).changes > 0;
}

/** Löscht eine gespeicherte Fahrt endgültig. */
export function deleteTrip(userId: number, id: number): boolean {
	getDb().prepare(`UPDATE planned SET status = 'offen', checkin_id = NULL WHERE user_id = ? AND checkin_id = ?`).run(userId, id);
	return getDb().prepare(`DELETE FROM checkins WHERE user_id = ? AND id = ? AND status = 'fertig'`).run(userId, id).changes > 0;
}

// ---------- Statistik ----------

const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
const delay = (s: string | null, a: string | null) => (s && a ? Math.floor(ms(a) / 60000) - Math.floor(ms(s) / 60000) : null);

export type Stats = {
	count: number;
	distanceKm: number;
	durationMin: number;
	withRealtime: number;
	punctual: number; // Ankunft weniger als 6 Minuten verspätet (Definition der DB)
	avgDelay: number | null; // Ø Ankunftsverspätung in Minuten
	maxDelay: { min: number; line: string; date: string } | null;
	byMonth: number[]; // 12 Werte
	byCategory: { category: string; count: number; km: number }[];
	topLines: { line: string; category: string; count: number }[];
	topStations: { name: string; count: number }[];
	topRoutes: { from: string; to: string; count: number }[];
};

const monthOf = (iso: string) => Number(new Intl.DateTimeFormat('de-DE', { month: 'numeric', timeZone: 'Europe/Berlin' }).format(new Date(iso))) - 1;

function top<T>(map: Map<string, T & { count: number }>, n: number) {
	return [...map.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

/**
 * Halte nach Ort zusammenfassen: Namen unterscheiden sich je nach Datenquelle („Lauffen(Neckar)“ / „Lauffen (N)“).
 * Halte bis 300 m Abstand gelten als derselbe; angezeigt wird der Name der neuesten Fahrt.
 */
export function stationNamer(trips: Trip[]) {
	const clusters: { lat: number; lon: number; name: string }[] = [];
	const cache = new Map<string, string>();
	const find = (name: string, lat: number | null, lon: number | null): string => {
		if (lat == null || lon == null) return name;
		const key = `${name}|${lat.toFixed(4)}|${lon.toFixed(4)}`;
		const hit = cache.get(key);
		if (hit) return hit;
		const k = Math.cos((lat * Math.PI) / 180);
		let c = clusters.find((c) => Math.hypot((c.lat - lat) * 111320, (c.lon - lon) * 111320 * k) < 300);
		if (!c) clusters.push((c = { lat, lon, name }));
		cache.set(key, c.name);
		return c.name;
	};
	// neueste zuerst, damit deren Namen gewinnen
	for (const t of [...trips].sort((a, b) => b.dep_scheduled.localeCompare(a.dep_scheduled))) {
		find(t.from_name, t.from_lat, t.from_lon);
		if (t.to_name) find(t.to_name, t.to_lat, t.to_lon);
	}
	return find;
}

export function computeStats(trips: Trip[]): Stats {
	const station = stationNamer(trips);
	const byMonth = Array(12).fill(0);
	const cats = new Map<string, { category: string; count: number; km: number }>();
	const lines = new Map<string, { line: string; category: string; count: number }>();
	const stations = new Map<string, { name: string; count: number }>();
	const routes = new Map<string, { from: string; to: string; count: number }>();
	let distance = 0;
	let duration = 0;
	let withRt = 0;
	let punctual = 0;
	let delaySum = 0;
	let maxDelay: Stats['maxDelay'] = null;

	for (const t of trips) {
		const km = (t.distance_m ?? 0) / 1000;
		distance += km;
		const dur = ms(t.arr_actual ?? t.arr_scheduled) - ms(t.dep_actual ?? t.dep_scheduled);
		if (Number.isFinite(dur) && dur > 0) duration += dur / 60000;
		byMonth[monthOf(t.dep_scheduled)]++;

		const d = delay(t.arr_scheduled, t.arr_actual);
		if (d !== null) {
			withRt++;
			delaySum += Math.max(0, d);
			if (d < 6) punctual++;
			if (d > 0 && (!maxDelay || d > maxDelay.min)) maxDelay = { min: d, line: t.line, date: t.dep_scheduled };
		}

		const c = cats.get(t.category) ?? { category: t.category, count: 0, km: 0 };
		c.count++;
		c.km += km;
		cats.set(t.category, c);
		const l = lines.get(t.line) ?? { line: t.line, category: t.category, count: 0 };
		l.count++;
		lines.set(t.line, l);
		const fromN = station(t.from_name, t.from_lat, t.from_lon);
		const toN = t.to_name ? station(t.to_name, t.to_lat, t.to_lon) : '';
		for (const name of [fromN, toN]) {
			if (!name) continue;
			const s = stations.get(name) ?? { name, count: 0 };
			s.count++;
			stations.set(name, s);
		}
		// Hin- und Rückrichtung zählen als dieselbe Strecke
		const [a, b] = [fromN, toN].sort();
		const key = `${a}→${b}`;
		const r = routes.get(key) ?? { from: a, to: b, count: 0 };
		r.count++;
		routes.set(key, r);
	}

	return {
		count: trips.length,
		distanceKm: Math.round(distance),
		durationMin: Math.round(duration),
		withRealtime: withRt,
		punctual,
		avgDelay: withRt ? Math.round((delaySum / withRt) * 10) / 10 : null,
		maxDelay,
		byMonth,
		byCategory: [...cats.values()].sort((a, b) => b.count - a.count),
		topLines: top(lines, 5),
		topStations: top(stations, 5),
		topRoutes: top(routes, 5).filter((r) => r.count > 1)
	};
}

// ---------- Bearbeiten und von Hand eintragen ----------

export const EDIT_CATEGORIES = ['fern', 'regio', 'sbahn', 'ubahn', 'tram', 'bus', 'sonst'] as const;

export type TripFields = {
	line: string;
	number: string;
	category: string;
	agency: string;
	direction: string;
	from_name: string;
	to_name: string;
	dep_scheduled: string;
	dep_actual: string | null;
	arr_scheduled: string;
	arr_actual: string | null;
	dep_track: string | null;
	arr_track: string | null;
	distance_m: number | null;
	note: string;
};

/** Prüft das Formular „Fahrt bearbeiten / eintragen“. Zeiten kommen als Berliner Ortszeit. */
export function parseTripForm(form: FormData): { fields: TripFields } | { error: string } {
	const text = (k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max);
	const opt = (k: string, max: number) => text(k, max) || null;
	const line = text('line', 40);
	const from = text('from_name', 120);
	const to = text('to_name', 120);
	if (!line || !from || !to) return { error: 'Linie, Start und Ziel sind Pflichtfelder.' };
	const category = text('category', 10);
	if (!(EDIT_CATEGORIES as readonly string[]).includes(category)) return { error: 'Bitte ein Verkehrsmittel wählen.' };

	const time = (k: string) => {
		const raw = text(k, 20);
		if (!raw) return { v: null as string | null, ok: true };
		const v = berlinToIso(raw);
		return { v, ok: v !== null };
	};
	const ds = time('dep_scheduled'), da = time('dep_actual'), as = time('arr_scheduled'), aa = time('arr_actual');
	if (!ds.v || !as.v || !ds.ok || !da.ok || !as.ok || !aa.ok) return { error: 'Bitte Abfahrt und Ankunft (Plan) als Datum mit Uhrzeit angeben.' };
	const span = Date.parse(as.v) - Date.parse(ds.v);
	if (span <= 0) return { error: 'Die Ankunft muss nach der Abfahrt liegen.' };
	if (span > 48 * 3600 * 1000) return { error: 'Eine Fahrt kann höchstens 48 Stunden dauern.' };
	if (Date.parse(ds.v) > Date.now() + 24 * 3600 * 1000) return { error: 'Fahrten in der Zukunft lassen sich nicht eintragen.' };

	let distance: number | null = null;
	const kmRaw = text('km', 12).replace(',', '.');
	if (kmRaw) {
		const n = Number(kmRaw);
		if (!Number.isFinite(n) || n < 0 || n > 5000) return { error: 'Die Strecke muss zwischen 0 und 5000 km liegen.' };
		distance = Math.round(n * 1000);
	}

	return {
		fields: {
			line, number: text('number', 20), category, agency: text('agency', 80), direction: text('direction', 120) || to,
			from_name: from, to_name: to,
			dep_scheduled: ds.v, dep_actual: da.v, arr_scheduled: as.v, arr_actual: aa.v,
			dep_track: opt('dep_track', 10), arr_track: opt('arr_track', 10),
			distance_m: distance, note: text('note', 1000)
		}
	};
}

export function updateTrip(userId: number, id: number, f: TripFields): boolean {
	return (
		getDb()
			.prepare(
				`UPDATE checkins SET line = ?, number = ?, category = ?, agency = ?, direction = ?, from_name = ?, to_name = ?,
					dep_scheduled = ?, dep_actual = ?, arr_scheduled = ?, arr_actual = ?, dep_track = ?, arr_track = ?, distance_m = ?, note = ?, updated_at = ?
				 WHERE user_id = ? AND id = ? AND status = 'fertig'`
			)
			.run(f.line, f.number, f.category, f.agency, f.direction, f.from_name, f.to_name, f.dep_scheduled, f.dep_actual, f.arr_scheduled, f.arr_actual,
				f.dep_track, f.arr_track, f.distance_m, f.note, Date.now(), userId, id).changes > 0
	);
}

/** Fahrt ohne Fahrplandaten speichern (z. B. ältere Fahrten). */
export function createManualTrip(userId: number, f: TripFields): number {
	const now = Date.now();
	const res = getDb()
		.prepare(
			`INSERT INTO checkins (user_id, provider, status, trip_id, line, number, category, agency, direction,
				from_stop_id, from_name, dep_scheduled, dep_actual, dep_track, to_stop_id, to_name, arr_scheduled, arr_actual, arr_track,
				distance_m, note, checked_in_at, checked_out_at, updated_at)
			 VALUES (?, 'manuell', 'fertig', ?, ?, ?, ?, ?, ?, 'manuell', ?, ?, ?, ?, 'manuell', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(userId, `manuell:${randomUUID()}`, f.line, f.number, f.category, f.agency, f.direction, f.from_name, f.dep_scheduled, f.dep_actual, f.dep_track,
			f.to_name, f.arr_scheduled, f.arr_actual, f.arr_track, f.distance_m, f.note, now, now, now);
	return Number(res.lastInsertRowid);
}

/** Werte für das Bearbeiten-Formular (Zeiten in Berliner Ortszeit). */
export const formValues = (t: Pick<Trip, 'line' | 'number' | 'category' | 'agency' | 'direction' | 'from_name' | 'to_name' | 'dep_scheduled' | 'dep_actual' | 'arr_scheduled' | 'arr_actual' | 'dep_track' | 'arr_track' | 'distance_m' | 'note'>) => ({
	line: t.line,
	number: t.number,
	category: t.category,
	agency: t.agency,
	direction: t.direction,
	from_name: t.from_name,
	to_name: t.to_name ?? '',
	dep_scheduled: isoToBerlin(t.dep_scheduled),
	dep_actual: isoToBerlin(t.dep_actual),
	arr_scheduled: isoToBerlin(t.arr_scheduled),
	arr_actual: isoToBerlin(t.arr_actual),
	dep_track: t.dep_track ?? '',
	arr_track: t.arr_track ?? '',
	km: t.distance_m ? String(Math.round(t.distance_m / 100) / 10).replace('.', ',') : '',
	note: t.note
});

