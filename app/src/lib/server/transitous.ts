import { learnAgency } from './operators.ts';
import { TRANSITOUS_URL } from '$app/env/private';
import { decodePolyline, type LatLon } from '../polyline.ts';

/*
  Anbindung an Transitous (MOTIS-API). Nutzungsbedingungen: https://transitous.org/api/
  - User-Agent mit App-Name, Version und Kontakt (hier: das GitHub-Repository)
  - Quellenangabe in der Oberfläche (siehe Attribution-Komponente)
  Alle Antworten werden kurz zwischengespeichert, damit möglichst wenige Anfragen rausgehen.
*/

const USER_AGENT = 'TrainTracking/1.3 (+https://github.com/derschuldige4k-beep/traintracking)';
const TIMEOUT_MS = 8000;

export class TransitousError extends Error {
	constructor(
		message: string,
		readonly status = 0
	) {
		super(message);
	}
}

// ---------- Zwischenspeicher ----------

const cache = new Map<string, { until: number; value: unknown }>();
const MAX_ENTRIES = 500;

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
	const hit = cache.get(key);
	if (hit && hit.until > Date.now()) return hit.value as T;
	const value = await load();
	if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
	cache.set(key, { until: Date.now() + ttlMs, value });
	return value;
}

async function call<T>(path: string, params: Record<string, string | number | boolean | undefined>): Promise<T> {
	const url = new URL(TRANSITOUS_URL + path);
	for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));

	let res: Response;
	try {
		res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
	} catch (e) {
		console.warn(`[transitous] ${path} nicht erreichbar:`, (e as Error).message);
		throw new TransitousError('Die Fahrplanauskunft ist gerade nicht erreichbar. Bitte gleich nochmal versuchen.');
	}
	if (!res.ok) {
		console.warn(`[transitous] ${path} antwortet mit ${res.status}`);
		throw new TransitousError(
			res.status === 429 ? 'Zu viele Anfragen an die Fahrplanauskunft. Bitte kurz warten.' : `Die Fahrplanauskunft meldet einen Fehler (${res.status}).`,
			res.status
		);
	}
	return (await res.json()) as T;
}

// ---------- Verkehrsmittel ----------

export type Category = 'fern' | 'regio' | 'sbahn' | 'ubahn' | 'tram' | 'bus' | 'sonst';

const MODE_CATEGORY: Record<string, Category> = {
	HIGHSPEED_RAIL: 'fern',
	LONG_DISTANCE: 'fern',
	NIGHT_RAIL: 'fern',
	REGIONAL_FAST_RAIL: 'regio',
	REGIONAL_RAIL: 'regio',
	RAIL: 'regio',
	SUBURBAN: 'sbahn',
	SUBWAY: 'ubahn',
	METRO: 'ubahn',
	TRAM: 'tram',
	CABLE_TRAM: 'tram',
	BUS: 'bus',
	COACH: 'bus'
};

export const categoryOf = (mode: string | undefined): Category => MODE_CATEGORY[mode ?? ''] ?? 'sonst';

/** Manche Verbünde führen U-/Stadtbahn und Stadtbahn-S-Bahnen als Tram – der Linienname verrät es. */
export function refineCategory(c: Category, line: string): Category {
	if (c !== 'tram' && c !== 'ubahn') return c;
	const l = line.trim().toUpperCase();
	if (/^S(\s|\d)/.test(l)) return 'sbahn';
	if (/^(U|STB)(\s|\d)/.test(l)) return 'ubahn';
	return c;
}

const RAIL = new Set<Category>(['fern', 'regio', 'sbahn', 'ubahn', 'tram']);
export const kindOf = (modes: string[] | undefined): 'zug' | 'bus' =>
	(modes ?? []).some((m) => RAIL.has(categoryOf(m))) ? 'zug' : 'bus';

// ---------- Haltestellen ----------

export type Stop = { id: string; name: string; lat: number; lon: number; kind: 'zug' | 'bus'; lines?: string; distance?: number };

type MotisPlace = { name: string; stopId?: string; parentId?: string; lat: number; lon: number; modes?: string[]; importance?: number };
type MotisMatch = { type: string; id: string; name: string; lat: number; lon: number; modes?: string[]; areas?: { name: string; default?: boolean }[] };

function distanceM(aLat: number, aLon: number, bLat: number, bLon: number) {
	const R = 6371000;
	const dLat = ((bLat - aLat) * Math.PI) / 180;
	const dLon = ((bLon - aLon) * Math.PI) / 180;
	const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
	return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}

const round3 = (n: number) => Math.round(n * 1000) / 1000; // ~100 m – reicht und schont den Zwischenspeicher

/** Haltestellen im Umkreis von ca. 1,5 km, nächstgelegene zuerst. */
export async function nearbyStops(lat: number, lon: number): Promise<Stop[]> {
	const la = round3(lat);
	const lo = round3(lon);
	const dLat = 0.0135; // ~1,5 km
	const dLon = 0.0135 / Math.cos((la * Math.PI) / 180);

	const places = await cached(`near:${la},${lo}`, 10 * 60 * 1000, () =>
		call<MotisPlace[]>('/api/v6/map/stops', {
			// MOTIS nimmt min/max direkt als Unter-/Obergrenze: min = Südwest-, max = Nordost-Ecke.
			min: `${(la - dLat).toFixed(5)},${(lo - dLon).toFixed(5)}`,
			max: `${(la + dLat).toFixed(5)},${(lo + dLon).toFixed(5)}`,
			grouped: true,
			language: 'de'
		})
	);

	// Bahnsteige derselben Station zusammenfassen (gleicher Name), nächstgelegenen behalten.
	const byName = new Map<string, Stop>();
	for (const p of places) {
		if (!p.stopId) continue;
		const stop: Stop = { id: p.parentId ?? p.stopId, name: p.name, lat: p.lat, lon: p.lon, kind: kindOf(p.modes), distance: distanceM(lat, lon, p.lat, p.lon) };
		const prev = byName.get(p.name);
		if (!prev || stop.distance! < prev.distance! || (prev.kind === 'bus' && stop.kind === 'zug')) {
			if (prev?.kind === 'zug') stop.kind = 'zug';
			byName.set(p.name, stop);
		}
	}
	return [...byName.values()].sort((a, b) => a.distance! - b.distance!).slice(0, 10);
}

/** Suche nach Haltestellen per Name, optional bevorzugt in der Nähe. */
export async function searchStops(text: string, near?: { lat: number; lon: number }): Promise<Stop[]> {
	const q = text.trim().slice(0, 80);
	if (q.length < 2) return [];
	const place = near ? `${round3(near.lat)},${round3(near.lon)}` : undefined;
	const matches = await cached(`search:${q.toLowerCase()}:${place ?? ''}`, 60 * 60 * 1000, () =>
		call<MotisMatch[]>('/api/v1/geocode', { text: q, type: 'STOP', language: 'de', numResults: 8, place })
	);
	return matches
		.filter((m) => m.type === 'STOP')
		.map((m) => {
			const area = m.areas?.find((a) => a.default)?.name;
			return {
				id: m.id,
				name: m.name,
				lat: m.lat,
				lon: m.lon,
				kind: kindOf(m.modes),
				lines: area && !m.name.includes(area) ? area : undefined,
				distance: near ? distanceM(near.lat, near.lon, m.lat, m.lon) : undefined
			};
		});
}

// ---------- Abfahrten ----------

export type Departure = {
	tripId: string;
	stopId: string; // Bahnsteig/Haltepunkt der Abfahrt (für das Einchecken)
	line: string;
	number: string;
	category: Category;
	direction: string;
	scheduled: string; // ISO
	actual: string; // ISO
	delayMin: number | null; // null = keine Echtzeitdaten
	track: string | null;
	trackChanged: boolean;
	cancelled: boolean;
	agency: string;
};

type MotisStopTime = {
	place: MotisPlace & { departure?: string; scheduledDeparture?: string; track?: string; scheduledTrack?: string; cancelled?: boolean };
	mode: string;
	realTime: boolean;
	headsign: string;
	tripTo?: { name: string };
	agencyName: string;
	agencyUrl?: string;
	tripId: string;
	routeShortName: string;
	tripShortName: string;
	displayName?: string;
	cancelled: boolean;
	tripCancelled: boolean;
};

type LineFields = { displayName?: string; routeShortName?: string; tripShortName?: string; headsign?: string; tripTo?: { name: string } };

// Linienname ohne angehängte Zugnummer, z. B. „MEX12 (19384)“ → „MEX12“.
function lineName(st: LineFields): string {
	const raw = (st.displayName || st.routeShortName || st.tripShortName || '?').trim();
	return raw.replace(/\s*\(\d+\)$/, '') || raw;
}

// Zugnummer ohne führende Nullen; bei Bus, Tram und Sonstigem sind das meist interne Nummern.
function tripNumber(st: LineFields, category: Category): string {
	if (!['fern', 'regio', 'sbahn'].includes(category)) return '';
	const n = (st.tripShortName ?? '').trim().replace(/^0+(?=\d)/, '');
	if (!n || n.length > 6 || lineName(st).includes(n)) return '';
	return n;
}

export const shortName = (name: string) => name.replace(/\bHauptbahnhof\b/g, 'Hbf').replace(/\s{2,}/g, ' ').trim();

// Manche Fahrpläne liefern nur „Hauptbahnhof“ als Ziel; dann den vollständigen Endhalt nehmen.
// Verglichen wird in Kurzform, damit „Hauptbahnhof“ auch zu „Tübingen Hbf“ passt.
const GENERIC = new Set(['hbf', 'bahnhof', 'bf', 'zob']);
function directionOf(st: LineFields): string {
	const head = shortName(st.headsign ?? '');
	const to = shortName(st.tripTo?.name ?? '');
	if (!head) return to;
	if (to && to !== head && (to.endsWith(head) || GENERIC.has(head.toLowerCase()))) return to;
	return head;
}

/** Abfahrten zwischen `from` und `to`; nachts mindestens 10, auch wenn sie später liegen. */
export async function departures(stopId: string, lat: number, lon: number, from: Date, to: Date): Promise<{ stopName: string; list: Departure[] }> {
	const window = Math.max(60, Math.round((to.getTime() - from.getTime()) / 1000));
	const minute = Math.floor(from.getTime() / 60000);
	const data = await cached(`dep:${stopId}:${minute}:${window}`, 30 * 1000, () =>
		call<{ stopTimes: MotisStopTime[]; place?: { name?: string } }>('/api/v6/stoptimes', {
			stopId,
			center: `${lat},${lon}`,
			time: new Date(minute * 60000).toISOString(),
			window,
			n: 10,
			language: 'de',
			withAlerts: false
		})
	);

	const list: Departure[] = [];
	const seen = new Set<string>();
	for (const st of data.stopTimes ?? []) {
		const scheduled = st.place.scheduledDeparture ?? st.place.departure;
		if (!scheduled) continue;
		const key = `${st.tripId}|${scheduled}`;
		if (seen.has(key)) continue; // gleiche Fahrt über mehrere Bahnsteige
		seen.add(key);

		const actual = st.place.departure ?? scheduled;
		// Wie auf der Anzeigetafel: Minuten der angezeigten Uhrzeiten vergleichen, Sekunden abschneiden.
		const delayMin = st.realTime ? Math.floor(Date.parse(actual) / 60000) - Math.floor(Date.parse(scheduled) / 60000) : null;
		const category = refineCategory(categoryOf(st.mode), lineName(st));
		list.push({
			tripId: st.tripId,
			stopId: st.place.stopId ?? stopId,
			line: lineName(st),
			number: tripNumber(st, category),
			category,
			direction: directionOf(st),
			scheduled,
			actual,
			delayMin,
			track: st.place.track ?? st.place.scheduledTrack ?? null,
			trackChanged: !!(st.place.track && st.place.scheduledTrack && st.place.track !== st.place.scheduledTrack),
			cancelled: !!(st.cancelled || st.tripCancelled || st.place.cancelled),
			agency: (learnAgency(st.agencyName, st.agencyUrl), st.agencyName ?? '')
		});
	}
	list.sort((a, b) => Date.parse(a.scheduled) - Date.parse(b.scheduled));
	return { stopName: data.place?.name ?? '', list };
}

// ---------- Einzelne Fahrt ----------

export type TripStop = {
	stopId: string;
	parentId: string | null;
	name: string;
	lat: number;
	lon: number;
	arrScheduled: string | null;
	arrActual: string | null; // null = keine Echtzeitdaten
	depScheduled: string | null;
	depActual: string | null;
	track: string | null;
	trackScheduled: string | null;
	cancelled: boolean;
	noExit: boolean; // Ausstieg laut Fahrplan nicht möglich
};

export type TripInfo = {
	tripId: string;
	line: string;
	number: string;
	category: Category;
	agency: string;
	direction: string;
	realtime: boolean;
	cancelled: boolean;
	stops: TripStop[];
	shape: LatLon[]; // Streckenverlauf der ganzen Fahrt (leer, wenn nicht geliefert)
	alerts: TripAlert[]; // Hinweise und Störungsmeldungen (leer, wenn keine geliefert)
};

/** Hinweis zur Fahrt (stopId gesetzt: gilt nur für diesen Halt). */
export type TripAlert = { header: string; text: string; url: string | null; severe: boolean; stopId: string | null; stopName: string | null };

type MotisAlert = {
	headerText?: string;
	descriptionText?: string;
	url?: string;
	severityLevel?: string;
	effect?: string;
	communicationPeriod?: { start?: string; end?: string }[];
};

type MotisTripPlace = MotisPlace & {
	arrival?: string;
	departure?: string;
	scheduledArrival?: string;
	scheduledDeparture?: string;
	track?: string;
	scheduledTrack?: string;
	cancelled?: boolean;
	dropoffType?: string;
	alerts?: MotisAlert[];
};

type MotisLeg = LineFields & {
	mode: string;
	realTime: boolean;
	cancelled?: boolean;
	agencyName?: string;
	agencyUrl?: string;
	tripId?: string;
	from: MotisTripPlace;
	to: MotisTripPlace;
	intermediateStops?: MotisTripPlace[];
	legGeometry?: { points: string; precision: number };
	alerts?: MotisAlert[];
};

const clip = (s: string | undefined, n: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Meldungen einsammeln: nur aktuell gültige, ohne Doppelte, Text gekürzt, Links nur http(s). */
function collectAlerts(legs: MotisLeg[]): TripAlert[] {
	const now = Date.now();
	const out: TripAlert[] = [];
	const seen = new Set<string>();
	const add = (a: MotisAlert, stop: MotisTripPlace | null) => {
		const periods = a.communicationPeriod ?? [];
		if (periods.length && !periods.some((p) => (!p.start || Date.parse(p.start) <= now) && (!p.end || Date.parse(p.end) >= now))) return;
		let header = clip(a.headerText, 200);
		let text = clip(a.descriptionText, 1000);
		if (!header) [header, text] = [text.slice(0, 200), text.length > 200 ? text : ''];
		if (!header) return;
		if (text === header) text = '';
		const key = `${stop?.stopId ?? ''}|${header}|${text}`;
		if (seen.has(key) || out.length >= 20) return;
		seen.add(key);
		let url: string | null = null;
		try {
			const u = new URL(a.url ?? '');
			if (u.protocol === 'https:' || u.protocol === 'http:') url = u.href;
		} catch {
			/* kein Link */
		}
		out.push({
			header,
			text,
			url,
			severe: a.severityLevel === 'SEVERE' || a.severityLevel === 'WARNING' || a.effect === 'NO_SERVICE' || a.effect === 'SIGNIFICANT_DELAYS' || a.effect === 'DETOUR',
			stopId: stop ? (stop.stopId ?? null) : null,
			stopName: stop ? shortName(stop.name) : null
		});
	};
	for (const l of legs) {
		for (const a of l.alerts ?? []) add(a, null);
		for (const p of [l.from, ...(l.intermediateStops ?? []), l.to]) for (const a of p.alerts ?? []) add(a, p);
	}
	return out;
}

function tripStop(p: MotisTripPlace, realtime: boolean, first: boolean, last: boolean): TripStop {
	const arrScheduled = first ? null : (p.scheduledArrival ?? p.arrival ?? null);
	const depScheduled = last ? null : (p.scheduledDeparture ?? p.departure ?? null);
	return {
		stopId: p.stopId ?? `${p.lat},${p.lon}`,
		parentId: p.parentId ?? null,
		name: shortName(p.name),
		lat: p.lat,
		lon: p.lon,
		arrScheduled,
		arrActual: realtime && arrScheduled ? (p.arrival ?? null) : null,
		depScheduled,
		depActual: realtime && depScheduled ? (p.departure ?? null) : null,
		track: p.track ?? p.scheduledTrack ?? null,
		trackScheduled: p.scheduledTrack ?? null,
		cancelled: !!p.cancelled,
		noExit: p.dropoffType === 'NOT_ALLOWED'
	};
}

/** Alle Halte einer Fahrt mit Plan- und Echtzeitdaten. */
export async function trip(tripId: string): Promise<TripInfo> {
	const data = await cached(`trip:${tripId}:${Math.floor(Date.now() / 30000)}`, 30 * 1000, () =>
		call<{ legs?: MotisLeg[] }>('/api/v6/trip', { tripId, language: 'de' }).catch((e) => {
			if (e instanceof TransitousError && (e.status === 404 || e.status === 400))
				throw new TransitousError('Diese Fahrt ist in der Fahrplanauskunft nicht (mehr) vorhanden.', e.status);
			throw e;
		})
	);
	const legs = (data.legs ?? []).filter((l) => l.from && l.to);
	if (!legs.length) throw new TransitousError('Zu dieser Fahrt liefert die Fahrplanauskunft keine Halte.');

	// Mehrere Abschnitte (z. B. Flügelzug, Linienwechsel) zu einer Halteliste zusammenfügen.
	const stops: TripStop[] = [];
	legs.forEach((leg, li) => {
		const places = [leg.from, ...(leg.intermediateStops ?? []), leg.to];
		places.forEach((p, pi) => {
			const s = tripStop(p, leg.realTime, li === 0 && pi === 0, li === legs.length - 1 && pi === places.length - 1);
			const prev = stops.at(-1);
			if (prev && pi === 0 && (prev.stopId === s.stopId || prev.name === s.name)) {
				prev.depScheduled = s.depScheduled;
				prev.depActual = s.depActual;
				return;
			}
			stops.push(s);
		});
	});

	const shape: LatLon[] = [];
	for (const l of legs) {
		if (!l.legGeometry?.points) continue;
		try {
			shape.push(...decodePolyline(l.legGeometry.points, l.legGeometry.precision ?? 6));
		} catch {
			/* kaputte Geometrie ignorieren */
		}
	}

	const leg = legs[0];
	const category = refineCategory(categoryOf(leg.mode), lineName(leg));
	return {
		tripId,
		line: lineName(leg),
		number: tripNumber(leg, category),
		category,
		agency: (learnAgency(leg.agencyName, leg.agencyUrl), leg.agencyName ?? ''),
		direction: directionOf(leg),
		realtime: legs.some((l) => l.realTime),
		cancelled: legs.every((l) => !!l.cancelled),
		stops,
		alerts: collectAlerts(legs),
		shape: shape.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180)
	};
}
