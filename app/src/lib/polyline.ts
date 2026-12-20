// Google-Polyline kodieren/dekodieren, vereinfachen und Länge messen (Browser und Server).

export type LatLon = [number, number];

export function decodePolyline(str: string, precision = 5): LatLon[] {
	const factor = 10 ** precision;
	const out: LatLon[] = [];
	let lat = 0;
	let lon = 0;
	let i = 0;
	while (i < str.length) {
		for (const which of [0, 1]) {
			let shift = 0;
			let result = 0;
			let b: number;
			do {
				b = str.charCodeAt(i++) - 63;
				result |= (b & 0x1f) << shift;
				shift += 5;
			} while (b >= 0x20 && i < str.length);
			const d = result & 1 ? ~(result >> 1) : result >> 1;
			if (which === 0) lat += d;
			else lon += d;
		}
		out.push([lat / factor, lon / factor]);
	}
	return out;
}

export function encodePolyline(points: LatLon[], precision = 5): string {
	const factor = 10 ** precision;
	let out = '';
	let pLat = 0;
	let pLon = 0;
	const enc = (v: number) => {
		let s = v < 0 ? ~(v << 1) : v << 1;
		let r = '';
		while (s >= 0x20) {
			r += String.fromCharCode((0x20 | (s & 0x1f)) + 63);
			s >>= 5;
		}
		return r + String.fromCharCode(s + 63);
	};
	for (const [la, lo] of points) {
		const a = Math.round(la * factor);
		const b = Math.round(lo * factor);
		out += enc(a - pLat) + enc(b - pLon);
		pLat = a;
		pLon = b;
	}
	return out;
}

const R = 6371000;
const rad = Math.PI / 180;
export function distM(a: LatLon, b: LatLon): number {
	const dLat = (b[0] - a[0]) * rad;
	const dLon = (b[1] - a[1]) * rad;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
	return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lengthM(points: LatLon[]): number {
	let s = 0;
	for (let i = 1; i < points.length; i++) s += distM(points[i - 1], points[i]);
	return s;
}

/** Index des Punkts, der `p` am nächsten liegt (ab `from`). */
export function nearestIndex(points: LatLon[], p: LatLon, from = 0): number {
	let best = from;
	let bestD = Infinity;
	for (let i = from; i < points.length; i++) {
		const d = distM(points[i], p);
		if (d < bestD) {
			bestD = d;
			best = i;
		}
	}
	return best;
}

/** Douglas-Peucker mit Toleranz in Metern (näherungsweise, flach projiziert). */
export function simplify(points: LatLon[], toleranceM = 8): LatLon[] {
	if (points.length < 3) return points;
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const k = Math.cos(points[0][0] * rad);
	const xy = points.map(([la, lo]) => [lo * k * 111320, la * 111320]);
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length) {
		const [a, b] = stack.pop()!;
		let maxD = 0;
		let idx = -1;
		const [ax, ay] = xy[a];
		const [bx, by] = xy[b];
		const dx = bx - ax;
		const dy = by - ay;
		const len2 = dx * dx + dy * dy || 1e-9;
		for (let i = a + 1; i < b; i++) {
			const [px, py] = xy[i];
			const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
			const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
			if (d > maxD) {
				maxD = d;
				idx = i;
			}
		}
		if (idx > 0 && maxD > toleranceM) {
			keep[idx] = 1;
			stack.push([a, idx], [idx, b]);
		}
	}
	return points.filter((_, i) => keep[i]);
}
