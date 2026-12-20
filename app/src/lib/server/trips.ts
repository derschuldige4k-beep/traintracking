import { getDb } from './db.ts';
import type { CheckinRow } from './checkins.ts';

/*
  Abgeschlossene Fahrten: Liste nach Jahr, Einzelansicht, Notiz, Löschen und Statistik.
  Jahresgrenzen gelten in deutscher Zeit.
*/

export type Trip = CheckinRow & { from_lat: number | null; from_lon: number | null; to_lat: number | null; to_lon: number | null };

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

export function computeStats(trips: Trip[]): Stats {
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
		for (const name of [t.from_name, t.to_name]) {
			if (!name) continue;
			const s = stations.get(name) ?? { name, count: 0 };
			s.count++;
			stations.set(name, s);
		}
		// Hin- und Rückrichtung zählen als dieselbe Strecke
		const [a, b] = [t.from_name, t.to_name ?? ''].sort();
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
