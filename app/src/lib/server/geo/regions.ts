import data from './regions.json';

/*
  Zuordnung Koordinate → Bundesland bzw. Staat, komplett offline.
  Grenzen: Natural Earth (gemeinfrei), vereinfacht auf ca. 300 m (Bundesländer) bzw. 1 km (Staaten).
  Liegt ein Punkt knapp außerhalb (Küste, Grenzbahnhof, Vereinfachung), gilt die nächste Region im Umkreis von ca. 5 km.
  Deutsche Haltestellen-Kennungen (IFOPT, z. B. „de:08125:…“) enthalten den Gemeindeschlüssel – dann ist das Bundesland exakt.
  Natural Earth zieht die Grenze an manchen Stellen ungenau (Konstanz liegt dort im Thurgau). Deshalb haben Bundesländer
  im Umkreis von 1,5 km Vorrang vor Nachbarstaaten.
*/

export type Region = { code: string; name: string; kind: 'land' | 'staat' };
type Raw = { code: string; name: string; kind: string; bbox: [number, number, number, number]; polys: number[][][] };

const REGIONS = (data as unknown as { regions: Raw[] }).regions;
const NEAR_DEG = 0.05;
const STATE_PREF_DEG = 0.0135; // ca. 1,5 km

const AGS: Record<string, string> = {
	'01': 'DE-SH', '02': 'DE-HH', '03': 'DE-NI', '04': 'DE-HB', '05': 'DE-NW', '06': 'DE-HE', '07': 'DE-RP', '08': 'DE-BW',
	'09': 'DE-BY', '10': 'DE-SL', '11': 'DE-BE', '12': 'DE-BB', '13': 'DE-MV', '14': 'DE-SN', '15': 'DE-ST', '16': 'DE-TH'
};
const IFOPT = /(?:^|[_:])de:(\d{2})\d{3}:/;

function inRing(r: number[], x: number, y: number): boolean {
	let inside = false;
	for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
		const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

function inRegion(g: Raw, x: number, y: number): boolean {
	for (const p of g.polys) {
		if (!inRing(p[0], x, y)) continue;
		let hole = false;
		for (let h = 1; h < p.length; h++) if (inRing(p[h], x, y)) hole = true;
		if (!hole) return true;
	}
	return false;
}

/** Kleinster Abstand (in Grad, grob) vom Punkt zum Rand der Region. */
function edgeDist(g: Raw, x: number, y: number): number {
	const k = Math.cos((y * Math.PI) / 180);
	let best = Infinity;
	for (const p of g.polys)
		for (const r of p)
			for (let i = 0; i + 3 < r.length; i += 2) {
				const ax = r[i] * k, ay = r[i + 1], bx = r[i + 2] * k, by = r[i + 3], px = x * k, py = y;
				const dx = bx - ax, dy = by - ay;
				const l2 = dx * dx + dy * dy;
				const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
				const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
				if (d < best) best = d;
			}
	return best;
}

const cache = new Map<string, Region | null>();

export function regionOf(lat: number | null, lon: number | null, stopId?: string | null): Region | null {
	const m = stopId ? IFOPT.exec(stopId) : null;
	const byId = m ? REGIONS.find((g) => g.code === AGS[m[1]]) : undefined;
	if (byId) return { code: byId.code, name: byId.name, kind: 'land' };
	if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
	const hit = cache.get(key);
	if (hit !== undefined) return hit;
	const cand = REGIONS.filter((g) => lon >= g.bbox[0] - NEAR_DEG && lon <= g.bbox[2] + NEAR_DEG && lat >= g.bbox[1] - NEAR_DEG && lat <= g.bbox[3] + NEAR_DEG);
	// Bundesländer zuerst (die liegen in der Liste vorn), dann Staaten
	let found: Raw | undefined = cand.find((g) => inRegion(g, lon, lat));
	if (found?.kind === 'staat') {
		const state = cand.find((g) => g.kind === 'land' && edgeDist(g, lon, lat) < STATE_PREF_DEG);
		if (state) found = state;
	}
	if (!found) {
		let best = NEAR_DEG;
		for (const g of cand) {
			const d = edgeDist(g, lon, lat);
			if (d < best) {
				best = d;
				found = g;
			}
		}
	}
	const r = found ? { code: found.code, name: found.name, kind: found.kind as Region['kind'] } : null;
	if (cache.size > 20000) cache.clear();
	cache.set(key, r);
	return r;
}

/** Staat einer Region: Bundesländer gehören zu Deutschland. */
export const countryOf = (r: Region) => (r.kind === 'land' ? { code: 'DE', name: 'Deutschland' } : { code: r.code, name: r.name });

export const STATE_COUNT = REGIONS.filter((g) => g.kind === 'land').length;
export const STATES = REGIONS.filter((g) => g.kind === 'land').map((g) => ({ code: g.code, name: g.name }));
