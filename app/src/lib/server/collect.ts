import { getDb } from './db.ts';
import { countryOf, regionOf, STATES } from './geo/regions.ts';

/*
  Sammeln und Erfolge: besuchte Bahnhöfe, Bundesländer, Staaten, Linien und Abzeichen.
  Alles wird bei Bedarf aus den gespeicherten Fahrten berechnet (chronologisch nachgespielt),
  damit nachgetragene, bearbeitete oder gelöschte Fahrten sofort richtig zählen. Nichts wird zusätzlich gespeichert.
*/

const RAIL = new Set(['fern', 'regio', 'sbahn']);
const CLUSTER_M = 300;
const SAME_NAME_M = 1500;

/**
 * Namenskern eines Halts: „Lauffen (N)“ und „Lauffen(Neckar)“ → „lauffen“, „Heilbronn Hbf“ und „Heilbronn Hauptbahnhof“ → „heilbronn“.
 * Quellen setzen den Punkt eines Bahnhofs unterschiedlich (Gebäude, Bahnsteig), teils mehrere hundert Meter auseinander.
 */
export function nameCore(name: string): string {
	return name
		.toLowerCase()
		.replace(/\(.*?\)/g, ' ')
		.replace(/\b(hauptbahnhof|hbf|bahnhof|bhf|bf)\b\.?/g, ' ')
		.replace(/[^a-zäöüß0-9]+/g, '');
}
const samePlace = (a: { lat: number; lon: number; core: string }, lat: number, lon: number, core: string) => {
	const d = dist(a, lat, lon);
	return d < CLUSTER_M || (!!core && a.core === core && d < SAME_NAME_M);
};

type Row = {
	id: number;
	status: string;
	line: string;
	category: string;
	from_stop_id: string;
	from_name: string;
	from_lat: number | null;
	from_lon: number | null;
	to_stop_id: string | null;
	to_name: string | null;
	to_lat: number | null;
	to_lon: number | null;
	dep_scheduled: string;
	dep_actual: string | null;
	arr_scheduled: string | null;
	arr_actual: string | null;
	distance_m: number | null;
};

export type Station = {
	name: string;
	lat: number;
	lon: number;
	rail: boolean; // mit Fern-, Regionalverkehr oder S-Bahn erreicht
	visits: number;
	first: string; // ISO der ersten Fahrt
	region: string | null; // Bundesland bzw. Staat
};

export type Badge = {
	id: string;
	icon: string;
	title: string;
	desc: string;
	level: number; // erreichte Stufe (0 = noch nicht)
	levels: number; // Anzahl Stufen (1 = einfaches Abzeichen)
	achievedAt: string | null; // Datum der zuletzt erreichten Stufe
	achievedTrip: number | null;
	progress: { value: number; next: number } | null; // Weg zur nächsten Stufe
};

export type Collection = {
	stations: Station[];
	railStations: number;
	allStops: number;
	states: { code: string; name: string; count: number; first: string | null }[];
	countries: { code: string; name: string; count: number; first: string }[];
	lines: { category: string; line: string; count: number }[];
	badges: Badge[];
};

const dist = (a: { lat: number; lon: number }, lat: number, lon: number) => {
	const k = Math.cos((lat * Math.PI) / 180);
	return Math.hypot((a.lat - lat) * 111320, (a.lon - lon) * 111320 * k);
};
const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
const berlin = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
function local(iso: string) {
	const p = Object.fromEntries(berlin.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
	return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

type Tiered = { id: string; icon: string; title: (n: number) => string; desc: (n: number) => string; tiers: number[] };
const TIERED: Tiered[] = [
	{ id: 'fahrten', icon: '🚆', title: (n) => (n === 1 ? 'Erste Fahrt' : `${n.toLocaleString('de-DE')} Fahrten`), desc: (n) => (n === 1 ? 'Die erste Fahrt eingecheckt' : `${n.toLocaleString('de-DE')} Fahrten insgesamt`), tiers: [1, 10, 50, 100, 250, 500, 1000, 2000] },
	{ id: 'km', icon: '📏', title: (n) => (n === 40075 ? 'Einmal um die Erde' : `${n.toLocaleString('de-DE')} km`), desc: (n) => (n === 40075 ? '40.075 km – so lang ist der Äquator' : `${n.toLocaleString('de-DE')} Kilometer unterwegs`), tiers: [100, 1000, 5000, 10000, 25000, 40075] },
	{ id: 'bahnhoefe', icon: '🚉', title: (n) => `${n} Bahnhöfe`, desc: (n) => `${n} verschiedene Bahnhöfe besucht`, tiers: [10, 25, 50, 100, 250, 500] },
	{ id: 'laender', icon: '🗺️', title: (n) => (n === 16 ? 'Alle 16 Bundesländer' : `${n} Bundesländer`), desc: (n) => (n === 16 ? 'In jedem Bundesland gewesen' : `In ${n} Bundesländern gewesen`), tiers: [2, 4, 8, 12, 16] },
	{ id: 'staaten', icon: '🌍', title: (n) => `${n} Staaten`, desc: (n) => `In ${n} Staaten unterwegs gewesen`, tiers: [2, 3, 5, 10] },
	{ id: 'linien', icon: '🔢', title: (n) => `${n} Linien`, desc: (n) => `${n} verschiedene Linien und Fernzüge`, tiers: [10, 25, 50, 100, 200] }
];

type Single = { id: string; icon: string; title: string; desc: string };
const SINGLE: Single[] = [
	{ id: 'nachteule', icon: '🦉', title: 'Nachteule', desc: 'Abfahrt zwischen 0 und 4 Uhr' },
	{ id: 'fruehaufsteher', icon: '🌅', title: 'Frühaufsteher', desc: 'Abfahrt zwischen 4 und 5:30 Uhr' },
	{ id: 'langstrecke', icon: '🛤️', title: 'Langstrecke', desc: 'Eine Fahrt mit 500 km oder mehr' },
	{ id: 'dauerfahrer', icon: '⏱️', title: 'Sitzfleisch', desc: 'Eine Fahrt von 5 Stunden oder länger' },
	{ id: 'bahntag', icon: '🔁', title: 'Bahntag', desc: '8 Fahrten an einem Tag' },
	{ id: 'mix', icon: '🎨', title: 'Verkehrsmittel-Mix', desc: 'Fern-, Regionalverkehr, S-Bahn, U-Bahn oder Tram und Bus genutzt' },
	{ id: 'puenktlich', icon: '✅', title: 'Pünktlich-Serie', desc: '10 Fahrten am Stück höchstens 5 Minuten zu spät' },
	{ id: 'pechvogel', icon: '🐌', title: 'Pechvogel', desc: 'Eine Fahrt mit 120 Minuten Verspätung oder mehr' },
	{ id: 'ausland', icon: '🧳', title: 'Grenzgänger', desc: 'Mit dem Zug über eine Staatsgrenze gefahren' },
	{ id: 'treue', icon: '💙', title: 'Stammlinie', desc: '100 Fahrten mit derselben Linie' }
];

function load(userId: number): Row[] {
	return getDb()
		.prepare(
			`SELECT id, status, line, category, from_stop_id, from_name, from_lat, from_lon, to_stop_id, to_name, to_lat, to_lon,
			        dep_scheduled, dep_actual, arr_scheduled, arr_actual, distance_m
			 FROM checkins WHERE user_id = ? ORDER BY dep_scheduled, id`
		)
		.all(userId) as Row[];
}

export function computeCollection(userId: number): Collection {
	const rows = load(userId);
	const stations: (Station & { stopId: string; core: string })[] = [];
	const states = new Map<string, { code: string; name: string; count: number; first: string }>();
	const countries = new Map<string, { code: string; name: string; count: number; first: string }>();
	const lines = new Map<string, { category: string; line: string; count: number }>();
	const perDay = new Map<string, number>();
	const cats = new Set<string>();

	const tierState = TIERED.map(() => ({ level: 0, at: null as string | null, trip: null as number | null }));
	const single = new Map<string, { at: string; trip: number }>();
	const metric: Record<string, number> = { fahrten: 0, km: 0, bahnhoefe: 0, laender: 0, staaten: 0, linien: 0 };
	let streak = 0;

	const visit = (name: string, lat: number | null, lon: number | null, stopId: string, rail: boolean, at: string): (Station & { stopId: string; core: string }) | null => {
		if (lat == null || lon == null) return null;
		const core = nameCore(name);
		let s = stations.find((c) => samePlace(c, lat, lon, core));
		if (!s) {
			const r = regionOf(lat, lon, stopId);
			s = { name, lat, lon, rail, visits: 0, first: at, region: r?.name ?? null, stopId, core };
			stations.push(s);
			if (r) {
				const c = countryOf(r);
				const add = (m: typeof states, code: string, n: string) => {
					const e = m.get(code) ?? { code, name: n, count: 0, first: at };
					e.count++;
					m.set(code, e);
				};
				if (r.kind === 'land') add(states, r.code, r.name);
				add(countries, c.code, c.name);
			}
		}
		s.name = name; // neuester Name gewinnt
		s.rail ||= rail;
		s.visits++;
		return s;
	};

	for (const t of rows) {
		const rail = RAIL.has(t.category);
		const at = t.dep_scheduled;
		const from = visit(t.from_name, t.from_lat, t.from_lon, t.from_stop_id, rail, at);
		if (t.status !== 'fertig') continue; // aktive Fahrt: nur der Einstieg zählt schon
		const to = t.to_name ? visit(t.to_name, t.to_lat, t.to_lon, t.to_stop_id ?? '', rail, at) : null;

		const lk = `${t.category}|${t.line.trim().toUpperCase()}`;
		const l = lines.get(lk) ?? { category: t.category, line: t.line.trim(), count: 0 };
		l.count++;
		lines.set(lk, l);
		cats.add(t.category === 'tram' ? 'ubahn' : t.category);

		metric.fahrten++;
		metric.km += (t.distance_m ?? 0) / 1000;
		metric.bahnhoefe = stations.filter((s) => s.rail).length;
		metric.laender = states.size;
		metric.staaten = countries.size;
		metric.linien = lines.size;

		TIERED.forEach((b, i) => {
			const st = tierState[i];
			while (st.level < b.tiers.length && metric[b.id] >= b.tiers[st.level]) {
				st.level++;
				st.at = at;
				st.trip = t.id;
			}
		});

		const earn = (id: string) => {
			if (!single.has(id)) single.set(id, { at, trip: t.id });
		};
		const dep = local(t.dep_actual ?? t.dep_scheduled);
		if (dep.minutes < 240) earn('nachteule');
		else if (dep.minutes < 330) earn('fruehaufsteher');
		if ((t.distance_m ?? 0) >= 500_000) earn('langstrecke');
		const dur = ms(t.arr_actual ?? t.arr_scheduled) - ms(t.dep_actual ?? t.dep_scheduled);
		if (dur >= 5 * 3600_000) earn('dauerfahrer');
		const d = local(t.dep_scheduled).day;
		perDay.set(d, (perDay.get(d) ?? 0) + 1);
		if ((perDay.get(d) ?? 0) >= 8) earn('bahntag');
		if (['fern', 'regio', 'sbahn', 'ubahn', 'bus'].every((c) => cats.has(c))) earn('mix');
		if (t.arr_actual && t.arr_scheduled) {
			const late = (ms(t.arr_actual) - ms(t.arr_scheduled)) / 60000;
			streak = late <= 5 ? streak + 1 : 0;
			if (streak >= 10) earn('puenktlich');
			if (late >= 120) earn('pechvogel');
		}
		if (rail && from && to && from.region && to.region) {
			const cf = regionOf(from.lat, from.lon, from.stopId);
			const ct = regionOf(to.lat, to.lon, to.stopId);
			if (cf && ct && countryOf(cf).code !== countryOf(ct).code) earn('ausland');
		}
		if (l.count >= 100) earn('treue');
	}

	const badges: Badge[] = [
		...TIERED.map((b, i): Badge => {
			const st = tierState[i];
			const shown = b.tiers[Math.max(0, st.level - 1)];
			const next = b.tiers[st.level];
			return {
				id: b.id,
				icon: b.icon,
				title: b.title(st.level ? shown : b.tiers[0]),
				desc: st.level ? b.desc(shown) : `Noch nicht erreicht: ${b.desc(b.tiers[0])}`,
				level: st.level,
				levels: b.tiers.length,
				achievedAt: st.at,
				achievedTrip: st.trip,
				progress: next !== undefined ? { value: Math.floor(metric[b.id]), next } : null
			};
		}),
		...SINGLE.map((b): Badge => {
			const e = single.get(b.id);
			return { id: b.id, icon: b.icon, title: b.title, desc: b.desc, level: e ? 1 : 0, levels: 1, achievedAt: e?.at ?? null, achievedTrip: e?.trip ?? null, progress: null };
		})
	];

	const stateList = STATES.map((s) => {
		const e = states.get(s.code);
		return { code: s.code, name: s.name, count: e?.count ?? 0, first: e?.first ?? null };
	}).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));

	return {
		stations: stations.map(({ stopId: _s, core: _c, ...s }) => s),
		railStations: stations.filter((s) => s.rail).length,
		allStops: stations.length,
		states: stateList,
		countries: [...countries.values()].sort((a, b) => b.count - a.count),
		lines: [...lines.values()].sort((a, b) => b.count - a.count || a.line.localeCompare(b.line, 'de', { numeric: true })),
		badges
	};
}

/** Abzeichen, die mit der zuletzt abgeschlossenen Fahrt neu erreicht wurden (für den Hinweis nach dem Auschecken). */
export function badgesOfTrip(userId: number, tripId: number): Badge[] {
	return computeCollection(userId).badges.filter((b) => b.achievedTrip === tripId);
}

/**
 * Ist dieser Halt neu? Prüft alle anderen Fahrten auf einen Halt im Umkreis von 300 m.
 * Liefert außerdem die laufende Nummer (der wievielte Bahnhof bzw. Halt) und ein neues Bundesland / einen neuen Staat.
 */
export function newPlaceInfo(userId: number, checkinId: number, name: string, lat: number | null, lon: number | null, stopId: string, rail: boolean) {
	if (lat == null || lon == null) return null;
	const db = getDb();
	const d = 0.015; // ca. 1,5 km Vorfilter
	const near = db
		.prepare(
			`SELECT from_name AS name, from_lat AS lat, from_lon AS lon FROM checkins WHERE user_id = ? AND id != ? AND from_lat BETWEEN ? AND ? AND from_lon BETWEEN ? AND ?
			 UNION ALL
			 SELECT to_name, to_lat, to_lon FROM checkins WHERE user_id = ? AND id != ? AND status = 'fertig' AND to_lat BETWEEN ? AND ? AND to_lon BETWEEN ? AND ?`
		)
		.all(userId, checkinId, lat - d, lat + d, lon - 2 * d, lon + 2 * d, userId, checkinId, lat - d, lat + d, lon - 2 * d, lon + 2 * d) as { name: string; lat: number; lon: number }[];
	const core = nameCore(name);
	if (near.some((p) => samePlace({ ...p, core: nameCore(p.name) }, lat, lon, core))) return null;
	const c = computeCollection(userId);
	const r = regionOf(lat, lon, stopId);
	const other = c.stations.filter((s) => !samePlace({ ...s, core: nameCore(s.name) }, lat, lon, core));
	const newRegion = r && !other.some((s) => s.region === r.name) ? r.name : null;
	return {
		rail,
		number: (rail ? other.filter((s) => s.rail).length : other.length) + 1,
		region: newRegion
	};
}
