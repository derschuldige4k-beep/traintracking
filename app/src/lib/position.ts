import { distM, nearestIndex, type LatLon } from './polyline.ts';

// Ungefähre Position eines Zuges: zwischen zwei Halten zeitanteilig entlang des Streckenverlaufs.

export type TimedStop = { lat: number; lon: number; arrScheduled: string | null; arrActual: string | null; depScheduled: string | null; depActual: string | null };

const ms = (a: string | null, s: string | null) => Date.parse(a ?? s ?? '');

export function makePositioner(stops: TimedStop[], line: LatLon[]) {
	const pts: LatLon[] = line.length > 1 ? line : stops.map((s) => [s.lat, s.lon] as LatLon);
	const cum = [0];
	for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1], pts[i]));
	const idx: number[] = [];
	let from = 0;
	for (const s of stops) {
		from = nearestIndex(pts, [s.lat, s.lon], from);
		idx.push(from);
	}

	function pointAt(d: number): LatLon {
		let i = 1;
		while (i < cum.length - 1 && cum[i] < d) i++;
		const a = pts[i - 1];
		const b = pts[i] ?? a;
		const span = cum[i] - cum[i - 1] || 1;
		const f = Math.max(0, Math.min(1, (d - cum[i - 1]) / span));
		return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
	}

	return (now: number): LatLon | null => {
		if (!stops.length) return null;
		const first = stops[0];
		if (now <= ms(first.depActual, first.depScheduled)) return [first.lat, first.lon];
		for (let i = 0; i < stops.length - 1; i++) {
			const s = stops[i];
			const n = stops[i + 1];
			const arrI = ms(s.arrActual, s.arrScheduled);
			const depI = ms(s.depActual, s.depScheduled);
			if (Number.isFinite(arrI) && arrI <= now && now < depI) return [s.lat, s.lon];
			const arrN = ms(n.arrActual, n.arrScheduled);
			if (depI <= now && now < arrN) {
				const f = (now - depI) / (arrN - depI || 1);
				return pointAt(cum[idx[i]] + f * (cum[idx[i + 1]] - cum[idx[i]]));
			}
		}
		const last = stops.at(-1)!;
		return [last.lat, last.lon];
	};
}
