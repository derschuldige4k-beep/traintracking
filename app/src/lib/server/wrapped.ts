import { listTrips, stationNamer, type Trip } from './trips.ts';
import { lineStyle } from '../lines.ts';
import { shortName } from './transitous.ts';
import { getLineColors } from './settings.ts';

/*
  Jahresrückblick: Kennzahlen eines Jahres mit verständlichen Vergleichen.
  Alles aus den eigenen Fahrten, keine externen Daten.
*/

const TZ = 'Europe/Berlin';
const fmtParts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function local(iso: string) {
	const p = Object.fromEntries(fmtParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
	return { y: +p.year, m: +p.month, d: +p.day, wd: p.weekday, h: +p.hour, min: +p.minute };
}
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS: Record<string, string> = { Mon: 'Montag', Tue: 'Dienstag', Wed: 'Mittwoch', Thu: 'Donnerstag', Fri: 'Freitag', Sat: 'Samstag', Sun: 'Sonntag' };

const ms = (s: string | null) => (s ? Date.parse(s) : NaN);
const delay = (s: string | null, a: string | null) => (s && a ? Math.floor(ms(a) / 60000) - Math.floor(ms(s) / 60000) : null);

export type TripRef = { id: number; line: string; category: string; from: string; to: string; date: string; value: number };

export type Wrapped = {
	year: number;
	count: number;
	km: number;
	minutes: number;
	days: number;
	streak: number;
	stations: number;
	topLines: { line: string; category: string; color: string; count: number }[];
	topStation: { name: string; count: number } | null;
	punctual: number | null; // Prozent
	withRealtime: number;
	delayMinutes: number;
	maxDelay: TripRef | null;
	longest: TripRef | null;
	month: { name: string; count: number } | null;
	weekday: { name: string; count: number } | null;
	earliest: (TripRef & { time: string }) | null;
	latest: (TripRef & { time: string }) | null;
	mix: { category: string; share: number }[];
	newStations: number | null; // erstmals besucht (verglichen mit allen Vorjahren)
};

function ref(t: Trip, value: number): TripRef {
	return { id: t.id, line: t.line, category: t.category, from: shortName(t.from_name), to: shortName(t.to_name ?? ''), date: t.dep_scheduled, value };
}

export function computeWrapped(userId: number, year: number): Wrapped {
	const trips = listTrips(userId, year);
	const station = stationNamer(listTrips(userId, null)); // Namen über alle Jahre einheitlich

	let km = 0;
	let minutes = 0;
	let withRt = 0;
	let punctual = 0;
	let delaySum = 0;
	let maxDelay: TripRef | null = null;
	let longest: TripRef | null = null;
	let earliest: (TripRef & { time: string }) | null = null;
	let latest: (TripRef & { time: string }) | null = null;
	let earliestKey = Infinity;
	let latestKey = -Infinity;
	const lines = new Map<string, { line: string; category: string; count: number }>();
	const stations = new Map<string, number>();
	const months = Array(12).fill(0);
	const weekdays = new Map<string, number>();
	const dayset = new Set<string>();
	const cats = new Map<string, number>();

	for (const t of trips) {
		const k = (t.distance_m ?? 0) / 1000;
		km += k;
		const dur = ms(t.arr_actual ?? t.arr_scheduled) - ms(t.dep_actual ?? t.dep_scheduled);
		if (Number.isFinite(dur) && dur > 0 && dur < 48 * 3600000) minutes += dur / 60000;
		const d = delay(t.arr_scheduled, t.arr_actual);
		if (d !== null) {
			withRt++;
			if (d < 6) punctual++;
			delaySum += Math.max(0, d);
			if (d > 0 && (!maxDelay || d > maxDelay.value)) maxDelay = ref(t, d);
		}
		if (k > 0 && (!longest || k > longest.value)) longest = ref(t, Math.round(k));

		const L = local(t.dep_scheduled);
		months[L.m - 1]++;
		weekdays.set(L.wd, (weekdays.get(L.wd) ?? 0) + 1);
		dayset.add(`${L.y}-${L.m}-${L.d}`);
		// Früheste Abfahrt ab 4 Uhr, späteste bis 4 Uhr nachts (Tag beginnt für Nachtschwärmer um 4)
		const minuteOfDay = L.h * 60 + L.min;
		const shifted = (minuteOfDay - 240 + 1440) % 1440;
		const time = `${String(L.h).padStart(2, '0')}:${String(L.min).padStart(2, '0')}`;
		if (shifted < earliestKey) {
			earliestKey = shifted;
			earliest = { ...ref(t, minuteOfDay), time };
		}
		if (shifted > latestKey) {
			latestKey = shifted;
			latest = { ...ref(t, minuteOfDay), time };
		}

		const lk = t.line.replace(/\s+/g, '').toUpperCase();
		const l = lines.get(lk) ?? { line: t.line, category: t.category, count: 0 };
		l.count++;
		lines.set(lk, l);
		for (const [n, la, lo] of [
			[t.from_name, t.from_lat, t.from_lon],
			[t.to_name, t.to_lat, t.to_lon]
		] as [string | null, number | null, number | null][]) {
			if (!n) continue;
			const name = station(n, la, lo);
			stations.set(name, (stations.get(name) ?? 0) + 1);
		}
		cats.set(t.category, (cats.get(t.category) ?? 0) + 1);
	}

	// Längste Serie aufeinanderfolgender Tage
	const days = [...dayset].map((s) => {
		const [y, m, d] = s.split('-').map(Number);
		return Date.UTC(y, m - 1, d) / 86400000;
	}).sort((a, b) => a - b);
	let streak = days.length ? 1 : 0;
	let cur = 1;
	for (let i = 1; i < days.length; i++) {
		cur = days[i] - days[i - 1] === 1 ? cur + 1 : 1;
		streak = Math.max(streak, cur);
	}

	// Neue Halte: in diesem Jahr, aber in keinem früheren
	const earlier = listTrips(userId, null).filter((t) => local(t.dep_scheduled).y < year);
	let newStations: number | null = null;
	if (earlier.length) {
		const before = new Set<string>();
		for (const t of earlier) {
			before.add(station(t.from_name, t.from_lat, t.from_lon));
			if (t.to_name) before.add(station(t.to_name, t.to_lat, t.to_lon));
		}
		newStations = [...stations.keys()].filter((s) => !before.has(s)).length;
	}

	const topStation = [...stations.entries()].sort((a, b) => b[1] - a[1])[0];
	const bestMonth = months.indexOf(Math.max(...months));
	const bestWd = [...weekdays.entries()].sort((a, b) => b[1] - a[1])[0];

	return {
		year,
		count: trips.length,
		km: Math.round(km),
		minutes: Math.round(minutes),
		days: dayset.size,
		streak,
		stations: stations.size,
		topLines: [...lines.values()]
			.sort((a, b) => b.count - a.count)
			.slice(0, 3)
			.map((l) => ({ ...l, color: lineStyle(l.line, l.category, getLineColors(userId)).bg })),
		topStation: topStation ? { name: shortName(topStation[0]), count: topStation[1] } : null,
		punctual: withRt ? Math.round((punctual / withRt) * 100) : null,
		withRealtime: withRt,
		delayMinutes: Math.round(delaySum),
		maxDelay,
		longest,
		month: trips.length ? { name: MONTHS[bestMonth], count: months[bestMonth] } : null,
		weekday: bestWd ? { name: WEEKDAYS[bestWd[0]] ?? bestWd[0], count: bestWd[1] } : null,
		earliest,
		latest,
		mix: [...cats.entries()].map(([category, n]) => ({ category, share: Math.round((n / Math.max(1, trips.length)) * 100) })).sort((a, b) => b.share - a.share),
		newStations
	};
}

/** Welches Jahr ist „dran“? Ab 1. Dezember das laufende, im Januar noch das vergangene. */
export function wrappedSeasonYear(now = Date.now()): number | null {
	const L = local(new Date(now).toISOString());
	if (L.m === 12) return L.y;
	if (L.m === 1) return L.y - 1;
	return null;
}
