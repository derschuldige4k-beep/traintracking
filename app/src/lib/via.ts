/** Gespeicherter Zwischenhalt einer Fahrt (kurze Schlüssel, weil je Fahrt viele davon in der Datenbank liegen). */
export type StoredStop = {
	i: string; // Halt-ID
	n: string; // Name
	a: string | null; // Ankunft laut Plan
	aa: string | null; // Ankunft tatsächlich (null = keine Echtzeit)
	d: string | null; // Abfahrt laut Plan
	da: string | null; // Abfahrt tatsächlich
	t: string | null; // Gleis
	ts?: string; // Gleis laut Plan, wenn abweichend
	x?: 1; // Halt fällt aus
};

/** Gespeicherte Zwischenhalte lesen; ungültige oder fehlende Angaben ergeben eine leere Liste. */
export function parseStops(json: string | null | undefined): StoredStop[] {
	if (!json) return [];
	try {
		const v = JSON.parse(json);
		return Array.isArray(v) ? v.filter((s) => s && typeof s.n === 'string' && typeof s.i === 'string') : [];
	} catch {
		return [];
	}
}

const isoOrNull = (v: unknown) => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** Zwischenhalte aus einer Importdatei prüfen. Ergebnis: JSON zum Speichern, '' (keine verfügbar) oder null (später nachladen). */
export function sanitizeStops(v: unknown): string | null {
	if (v === '') return '';
	if (typeof v !== 'string' || v.length > 200_000) return null;
	let raw: unknown;
	try {
		raw = JSON.parse(v);
	} catch {
		return null;
	}
	if (!Array.isArray(raw)) return null;
	const out: StoredStop[] = [];
	for (const x of raw.slice(0, 400)) {
		if (!x || typeof x !== 'object') continue;
		const r = x as Record<string, unknown>;
		const n = clip(r.n, 120);
		if (!n) continue;
		const s: StoredStop = { i: clip(r.i, 400) || n, n, a: isoOrNull(r.a), aa: isoOrNull(r.aa), d: isoOrNull(r.d), da: isoOrNull(r.da), t: clip(r.t, 10) || null };
		if (clip(r.ts, 10)) s.ts = clip(r.ts, 10);
		if (r.x === 1) s.x = 1;
		out.push(s);
	}
	return JSON.stringify(out);
}
