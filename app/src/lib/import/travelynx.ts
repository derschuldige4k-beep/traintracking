import { distM, encodePolyline, lengthM, nearestIndex, simplify, type LatLon } from '../polyline.ts';
import type { ImportTrip } from './types.ts';

/*
  Umrechnung des travelynx-JSON-Exports (Konto → Export → Fahrten).
  Läuft im Browser, damit die große Datei nicht hochgeladen werden muss.
*/

type Tx = {
	id: number;
	type: string | null;
	line: string | null;
	no: string | number | null;
	from_name: string;
	to_name: string;
	from_eva?: number;
	to_eva?: number;
	from_latlon?: [number, number] | null;
	to_latlon?: [number, number] | null;
	from_platform?: string | null;
	to_platform?: string | null;
	sched_dep_ts: number;
	sched_arr_ts: number;
	rt_dep_ts?: number | null;
	rt_arr_ts?: number | null;
	distance_route?: number | null;
	distance_beeline?: number | null;
	polyline?: ([number, number] | [number, number, number])[] | null;
	route?: [string, number | null, { lat?: number; lon?: number } | null][];
	route_dep_index?: number;
	route_arr_index?: number;
	user_data?: { comment?: string; operators?: string[] } | null;
	cancelled?: number;
};

// Typen, bei denen eine reine Zahl als Linie zum Typ gehört („RE“ + „8“ → „RE8“)
const PREFIX_TYPES = new Set(['S', 'RE', 'RB', 'MEX', 'IRE', 'R', 'U', 'IC', 'ICE', 'EC', 'ECE', 'NJ', 'FLX', 'EN', 'RJ', 'RJX', 'TGV', 'FEX']);
const FERN = new Set(['ICE', 'IC', 'EC', 'ECE', 'NJ', 'EN', 'FLX', 'RJ', 'RJX', 'TGV', 'ES', 'EST', 'D']);

function lineName(t: Tx): string {
	const type = (t.type ?? '').trim();
	const line = (t.line ?? '').trim();
	const no = String(t.no ?? '').trim();
	if (!line) {
		if (type === 'Bus' || type === 'STR') return no || type || '?';
		if (type === 'U' || type === 'U-Bahn') return no ? `U${no}` : 'U';
		return [type, no].filter(Boolean).join(' ') || '?';
	}
	if (/^\d+$/.test(line) && PREFIX_TYPES.has(type)) return `${type}${line}`;
	return line;
}

function category(t: Tx, line: string): string {
	const l = line.toUpperCase();
	const type = (t.type ?? '').toUpperCase();
	if (/^S\s?\d/.test(l)) return 'sbahn';
	if (/^(U|STB)\s?\d/.test(l) || type === 'U' || type === 'U-BAHN' || type === 'STB') return 'ubahn';
	if (type === 'STR' || type === 'TRAM') return 'tram';
	if (type === 'BUS') return 'bus';
	const word = l.split(/[\s\d]/)[0];
	if (FERN.has(word) || FERN.has(type)) return 'fern';
	if (type === 'S') return 'sbahn';
	return 'regio';
}

function tripNumber(t: Tx, line: string, cat: string): string {
	if (!['fern', 'regio', 'sbahn'].includes(cat)) return '';
	const n = String(t.no ?? '').trim().replace(/^0+(?=\d)/, '');
	if (!n || n === '0' || n.length > 6 || line.replace(/\s/g, '').includes(n)) return '';
	return n;
}

const iso = (ts: number | null | undefined) => (ts && Number.isFinite(ts) ? new Date(ts * 1000).toISOString() : null);
const ll = (v: unknown): LatLon | null =>
	Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 ? [v[0], v[1]] : null;

/** Streckenverlauf zwischen Ein- und Ausstieg: aus der Polyline, sonst aus den Halten der Fahrt. */
function shape(t: Tx, from: LatLon | null, to: LatLon | null): { line: LatLon[]; distance: number | null } {
	const beeline = from && to ? distM(from, to) : null;
	const plausible = (len: number) => beeline === null || (len >= beeline * 0.95 && len <= beeline * 3 + 2000);
	// Hat travelynx eine Länge von Halt zu Halt, darf der Gleisverlauf nur wenig länger sein (sonst falsch geschnitten, z. B. Schleifen).
	const ref = t.distance_route && t.distance_route > 0 ? t.distance_route : null;
	const plausibleShape = (len: number) => plausible(len) && (ref === null || (len >= ref * 0.9 && len <= ref * 1.3 + 1000));

	if (t.polyline && t.polyline.length > 1 && from && to) {
		const pts: LatLon[] = t.polyline.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [p[1], p[0]]);
		let a = t.polyline.findIndex((p) => p.length > 2 && p[2] === t.from_eva);
		let b = a >= 0 ? t.polyline.findIndex((p, i) => i > a && p.length > 2 && p[2] === t.to_eva) : -1;
		if (a < 0 || b < 0) {
			a = nearestIndex(pts, from);
			b = nearestIndex(pts, to, a);
		}
		const seg = pts.slice(a, b + 1);
		if (seg.length > 1) {
			const len = lengthM([from, ...seg, to]);
			if (plausibleShape(len)) return { line: [from, ...seg, to], distance: Math.round(len) };
		}
	}

	// Ohne (brauchbare) Polyline: von Halt zu Halt
	const r = t.route ?? [];
	const di = t.route_dep_index ?? 0;
	const ai = t.route_arr_index ?? r.length - 1;
	const stops = r
		.slice(Math.max(0, di), Math.min(r.length, ai + 1))
		.map((s) => (s?.[2] ? ll([s[2].lat, s[2].lon]) : null))
		.filter((p): p is LatLon => !!p);
	const line = [from, ...stops, to].filter((p): p is LatLon => !!p);
	const dedup = line.filter((p, i) => i === 0 || distM(p, line[i - 1]) > 1);
	const stopLen = dedup.length > 1 ? lengthM(dedup) : null;
	const distance =
		t.distance_route && t.distance_route > 0 && plausible(t.distance_route) ? Math.round(t.distance_route) : stopLen !== null ? Math.round(stopLen) : beeline ? Math.round(beeline) : null;
	return { line: dedup, distance };
}

export function convertTravelynx(raw: unknown): { trips: ImportTrip[]; skipped: number } {
	if (!Array.isArray(raw)) throw new Error('Das ist kein travelynx-Export (erwartet wird eine Liste von Fahrten).');
	const trips: ImportTrip[] = [];
	let skipped = 0;
	for (const t of raw as Tx[]) {
		if (!t || typeof t !== 'object' || !t.id || !t.from_name || !t.to_name || !t.sched_dep_ts || !t.sched_arr_ts || t.cancelled) {
			skipped++;
			continue;
		}
		const line = lineName(t);
		const cat = category(t, line);
		const from = ll(t.from_latlon);
		const to = ll(t.to_latlon);
		const s = shape(t, from, to);
		const route = t.route ?? [];
		trips.push({
			ext_id: String(t.id),
			line: line.slice(0, 40),
			number: tripNumber(t, line, cat),
			category: cat,
			// Kürzel wie „hnv031“ oder „SBSBUS“ sind interne Codes, keine Betreibernamen
			agency: (t.user_data?.operators?.find((o) => typeof o === 'string' && !/^[a-z]{2,5}\d{2,4}$/i.test(o) && !/^[A-Z]{3,8}$/.test(o)) ?? '').slice(0, 80),
			direction: String(route.at(-1)?.[0] ?? t.to_name).slice(0, 120),
			from_name: t.from_name.slice(0, 120),
			to_name: t.to_name.slice(0, 120),
			from_lat: from?.[0] ?? null,
			from_lon: from?.[1] ?? null,
			to_lat: to?.[0] ?? null,
			to_lon: to?.[1] ?? null,
			dep_scheduled: iso(t.sched_dep_ts)!,
			dep_actual: iso(t.rt_dep_ts),
			arr_scheduled: iso(t.sched_arr_ts)!,
			arr_actual: iso(t.rt_arr_ts),
			dep_track: t.from_platform ? String(t.from_platform).slice(0, 10) : null,
			arr_track: t.to_platform ? String(t.to_platform).slice(0, 10) : null,
			distance_m: s.distance,
			geometry: s.line.length > 1 ? encodePolyline(simplify(s.line, 10)) : null,
			note: (t.user_data?.comment ?? '').slice(0, 1000)
		});
	}
	return { trips, skipped };
}
