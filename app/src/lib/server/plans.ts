import { getDb } from './db.ts';
import { departures, searchStops, TransitousError } from './transitous.ts';
import { EDIT_CATEGORIES } from './trips.ts';

/*
  Geplante Fahrten (z. B. aus einem DB-Ticket). Am Reisetag sucht die App die echte Abfahrt
  anhand von Bahnhof, Zugnummer und Zeit und führt zum Einchecken bzw. Nachtragen.
*/

export type Plan = {
	id: number;
	label: string;
	seq: number;
	line: string;
	number: string;
	category: string;
	from_name: string;
	to_name: string;
	dep_scheduled: string;
	arr_scheduled: string;
	dep_track: string | null;
	arr_track: string | null;
	reservation: string;
	status: 'offen' | 'erledigt';
	checkin_id: number | null;
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const time = (v: unknown) => {
	if (typeof v !== 'string' || v.length > 40) return null;
	const t = Date.parse(v);
	return Number.isFinite(t) && t > Date.UTC(2000, 0, 1) && t < Date.now() + 800 * 86400000 ? new Date(t).toISOString() : null;
};

export type PlanInput = Omit<Plan, 'id' | 'status' | 'checkin_id'> & { ref: string };

export function validatePlan(x: unknown): PlanInput | null {
	if (!x || typeof x !== 'object') return null;
	const r = x as Record<string, unknown>;
	const ref = str(r.ref, 80);
	const line = str(r.line, 40);
	const from = str(r.from_name, 120);
	const to = str(r.to_name, 120);
	const dep = time(r.dep_scheduled);
	const arr = time(r.arr_scheduled);
	const category = str(r.category, 10);
	if (!/^[a-f0-9]{16,64}$/.test(ref) || !line || !from || !to || !dep || !arr || !(EDIT_CATEGORIES as readonly string[]).includes(category)) return null;
	const span = Date.parse(arr) - Date.parse(dep);
	if (span <= 0 || span > 48 * 3600000) return null;
	return {
		ref,
		label: str(r.label, 40),
		seq: Number.isInteger(r.seq) ? Math.max(0, Math.min(50, r.seq as number)) : 0,
		line,
		number: str(r.number, 20),
		category,
		from_name: from,
		to_name: to,
		dep_scheduled: dep,
		arr_scheduled: arr,
		dep_track: str(r.dep_track, 10) || null,
		arr_track: str(r.arr_track, 10) || null,
		reservation: str(r.reservation, 200)
	};
}

export function addPlans(userId: number, raw: unknown[]): { added: number; duplicates: number; invalid: number } {
	const db = getDb();
	const ins = db.prepare(
		`INSERT INTO planned (user_id, ref, label, seq, line, number, category, from_name, to_name, dep_scheduled, arr_scheduled, dep_track, arr_track, reservation, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, ref) DO NOTHING`
	);
	let added = 0;
	let duplicates = 0;
	let invalid = 0;
	db.transaction(() => {
		for (const x of raw) {
			const p = validatePlan(x);
			if (!p) {
				invalid++;
				continue;
			}
			const res = ins.run(userId, p.ref, p.label, p.seq, p.line, p.number, p.category, p.from_name, p.to_name, p.dep_scheduled, p.arr_scheduled, p.dep_track, p.arr_track, p.reservation, Date.now());
			if (res.changes) added++;
			else duplicates++;
		}
	})();
	return { added, duplicates, invalid };
}

/** Offene Pläne (auch verpasste der letzten 7 Tage) und erledigte der letzten 7 Tage. */
export function listPlans(userId: number): Plan[] {
	const since = new Date(Date.now() - 7 * 86400000).toISOString();
	return getDb()
		.prepare(`SELECT * FROM planned WHERE user_id = ? AND arr_scheduled >= ? ORDER BY dep_scheduled, seq`)
		.all(userId, since) as Plan[];
}

/** Für die Startseite: offen, Abfahrt in den nächsten 18 Stunden oder vor höchstens 3 Stunden. */
export function plansSoon(userId: number, now = Date.now()): Plan[] {
	return getDb()
		.prepare(`SELECT * FROM planned WHERE user_id = ? AND status = 'offen' AND dep_scheduled BETWEEN ? AND ? ORDER BY dep_scheduled, seq`)
		.all(userId, new Date(now - 3 * 3600000).toISOString(), new Date(now + 18 * 3600000).toISOString()) as Plan[];
}

export function getPlan(userId: number, id: number): Plan | null {
	return (getDb().prepare(`SELECT * FROM planned WHERE user_id = ? AND id = ?`).get(userId, id) as Plan | undefined) ?? null;
}

export function deletePlan(userId: number, id: number): boolean {
	return getDb().prepare(`DELETE FROM planned WHERE user_id = ? AND id = ?`).run(userId, id).changes > 0;
}

export function markPlanDone(userId: number, id: number, checkinId: number) {
	getDb().prepare(`UPDATE planned SET status = 'erledigt', checkin_id = ? WHERE user_id = ? AND id = ?`).run(checkinId, userId, id);
}

const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase();
const nameKey = (s: string) =>
	s
		.toLowerCase()
		.replace(/hauptbahnhof/g, 'hbf')
		.replace(/[^a-z0-9äöüß]/g, '');

async function station(name: string) {
	const hits = await searchStops(name);
	// Gleicher Name bevorzugt, sonst erster Bahnhof
	return hits.find((h) => nameKey(h.name) === nameKey(name)) ?? hits.find((h) => h.kind === 'zug') ?? hits[0] ?? null;
}

export type PlanTarget =
	| { kind: 'fahrt'; tripId: string; stopId: string; scheduled: string; ziel: { lat: number; lon: number } | null; actual?: string; delayMin?: number | null; track?: string | null; cancelled?: boolean }
	| { kind: 'abfahrten'; stop: { id: string; name: string; lat: number; lon: number }; at: string; message: string }
	| { kind: 'fehler'; message: string };

/** Sucht zur geplanten Fahrt die echte Abfahrt (Zugnummer/Linie, ±60 Min. um die Planzeit). */
export async function resolvePlan(p: Plan): Promise<PlanTarget> {
	try {
		const from = await station(p.from_name);
		if (!from) return { kind: 'fehler', message: `Bahnhof „${p.from_name}“ wurde in der Fahrplanauskunft nicht gefunden.` };
		const dep = Date.parse(p.dep_scheduled);
		const { list } = await departures(from.id, from.lat, from.lon, new Date(dep - 30 * 60000), new Date(dep + 90 * 60000));
		const want = norm(p.line);
		const match =
			list.find((d) => p.number && (d.number === p.number || norm(d.line).endsWith(p.number)) && Math.abs(Date.parse(d.scheduled) - dep) < 60 * 60000) ??
			list.find((d) => norm(d.line) === want && Math.abs(Date.parse(d.scheduled) - dep) < 3 * 60000);
		if (!match) {
			return {
				kind: 'abfahrten',
				stop: { id: from.id, name: from.name, lat: from.lat, lon: from.lon },
				at: p.dep_scheduled,
				message: `${p.line} wurde in den Abfahrten nicht eindeutig gefunden. Bitte die Abfahrt selbst wählen.`
			};
		}
		const to = await station(p.to_name).catch(() => null);
		return { kind: 'fahrt', tripId: match.tripId, stopId: match.stopId, scheduled: match.scheduled, ziel: to ? { lat: to.lat, lon: to.lon } : null, actual: match.actual, delayMin: match.delayMin, track: match.track, cancelled: match.cancelled };
	} catch (e) {
		if (e instanceof TransitousError) return { kind: 'fehler', message: e.message };
		throw e;
	}
}
