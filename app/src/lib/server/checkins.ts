import { getDb } from './db.ts';
import { trip as loadTrip, TransitousError, type TripInfo, type TripStop } from './transitous.ts';

/*
  Check-ins: höchstens eine aktive Fahrt pro Benutzer (eindeutiger Index in der Datenbank).
  Einstieg und Ausstieg werden über Halt-Kennung und Planzeit wiedergefunden, weil sich die
  Halteliste einer Fahrt durch Echtzeitdaten ändern kann.
*/

export const AUTO_CHECKOUT_MIN = 30;

export type CheckinRow = {
	id: number;
	status: 'aktiv' | 'fertig';
	trip_id: string;
	line: string;
	number: string;
	category: string;
	agency: string;
	direction: string;
	from_stop_id: string;
	from_name: string;
	dep_scheduled: string;
	dep_actual: string | null;
	dep_track: string | null;
	dep_track_scheduled: string | null;
	to_stop_id: string | null;
	to_name: string | null;
	arr_scheduled: string | null;
	arr_actual: string | null;
	arr_track: string | null;
	arr_track_scheduled: string | null;
	distance_m: number | null;
	note: string;
	auto_checkout: number;
	checked_in_at: number;
	checked_out_at: number | null;
};

export class CheckinError extends Error {}

const same = (a: string | null, b: string | null) => !!a && !!b && Date.parse(a) === Date.parse(b);

/** Sucht einen Halt in der Fahrt: erst Kennung und Planzeit, dann nur Kennung, dann Name und Planzeit. */
export function findStop(stops: TripStop[], id: string, scheduled: string | null, kind: 'dep' | 'arr', from = 0): number {
	const time = (s: TripStop) => (kind === 'dep' ? s.depScheduled : s.arrScheduled);
	const idMatch = (s: TripStop) => s.stopId === id || s.parentId === id;
	const tries: ((s: TripStop) => boolean)[] = [
		(s) => idMatch(s) && (!scheduled || same(time(s), scheduled)),
		(s) => idMatch(s),
		(s) => !!scheduled && same(time(s), scheduled)
	];
	for (const t of tries) {
		const i = stops.findIndex((s, idx) => idx >= from && t(s));
		if (i >= 0) return i;
	}
	return -1;
}

function distanceM(stops: TripStop[], a: number, b: number): number {
	let sum = 0;
	for (let i = a; i < b; i++) {
		const p = stops[i];
		const q = stops[i + 1];
		const rad = Math.PI / 180;
		const dLat = (q.lat - p.lat) * rad;
		const dLon = (q.lon - p.lon) * rad;
		const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(dLon / 2) ** 2;
		sum += 2 * 6371000 * Math.asin(Math.sqrt(h));
	}
	return Math.round(sum);
}

export function activeCheckin(userId: number): CheckinRow | null {
	return (getDb().prepare(`SELECT * FROM checkins WHERE user_id = ? AND status = 'aktiv'`).get(userId) as CheckinRow | undefined) ?? null;
}

export function lastFinished(userId: number): CheckinRow | null {
	return (
		(getDb().prepare(`SELECT * FROM checkins WHERE user_id = ? AND status = 'fertig' ORDER BY checked_out_at DESC LIMIT 1`).get(userId) as
			| CheckinRow
			| undefined) ?? null
	);
}

function insertTrip(userId: number, t: TripInfo, boardIdx: number, exitIdx: number | null, status: 'aktiv' | 'fertig'): number {
	const b = t.stops[boardIdx];
	if (!b || !b.depScheduled) throw new CheckinError('An diesem Halt kann man in diese Fahrt nicht einsteigen.');
	const e = exitIdx === null ? null : t.stops[exitIdx];
	if (exitIdx !== null && (!e || exitIdx <= boardIdx)) throw new CheckinError('Der Ausstieg muss nach dem Einstieg liegen.');

	const now = Date.now();
	const res = getDb()
		.prepare(
			`INSERT INTO checkins (user_id, status, trip_id, line, number, category, agency, direction,
				from_stop_id, from_name, from_lat, from_lon, dep_scheduled, dep_actual, dep_track, dep_track_scheduled,
				to_stop_id, to_name, to_lat, to_lon, arr_scheduled, arr_actual, arr_track, arr_track_scheduled, distance_m,
				checked_in_at, checked_out_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			userId, status, t.tripId, t.line, t.number, t.category, t.agency, t.direction,
			b.stopId, b.name, b.lat, b.lon, b.depScheduled, b.depActual, b.track, b.trackScheduled,
			e?.stopId ?? null, e?.name ?? null, e?.lat ?? null, e?.lon ?? null, e?.arrScheduled ?? null, e?.arrActual ?? null, e?.track ?? null, e?.trackScheduled ?? null,
			e ? distanceM(t.stops, boardIdx, exitIdx!) : null,
			now, status === 'fertig' ? now : null, now
		);
	return Number(res.lastInsertRowid);
}

/** Einchecken. Ausstieg ist optional und kann später gewählt werden. */
export function checkIn(userId: number, t: TripInfo, boardIdx: number, exitIdx: number | null): number {
	if (activeCheckin(userId)) throw new CheckinError('Du bist bereits eingecheckt. Bitte erst auschecken oder den Check-in rückgängig machen.');
	return insertTrip(userId, t, boardIdx, exitIdx, 'aktiv');
}

/** Vergangene Fahrt direkt als abgeschlossen speichern (ohne Check-in). Geht auch während einer laufenden Fahrt. */
export function addPastTrip(userId: number, t: TripInfo, boardIdx: number, exitIdx: number): number {
	const e = t.stops[exitIdx];
	if (!e?.arrScheduled || Date.parse(e.arrActual ?? e.arrScheduled) > Date.now())
		throw new CheckinError('Diese Fahrt ist noch nicht angekommen. Bitte normal einchecken.');
	return insertTrip(userId, t, boardIdx, exitIdx, 'fertig');
}

/** Ein- und Ausstieg einer gespeicherten Fahrt anhand der Halteliste neu setzen. */
export function setTripStops(userId: number, id: number, t: TripInfo, boardIdx: number, exitIdx: number): void {
	const b = t.stops[boardIdx];
	const e = t.stops[exitIdx];
	if (!b?.depScheduled || !e?.arrScheduled || exitIdx <= boardIdx) throw new CheckinError('Der Ausstieg muss nach dem Einstieg liegen.');
	getDb()
		.prepare(
			`UPDATE checkins SET from_stop_id = ?, from_name = ?, from_lat = ?, from_lon = ?, dep_scheduled = ?, dep_actual = ?, dep_track = ?, dep_track_scheduled = ?,
				to_stop_id = ?, to_name = ?, to_lat = ?, to_lon = ?, arr_scheduled = ?, arr_actual = ?, arr_track = ?, arr_track_scheduled = ?,
				distance_m = ?, updated_at = ? WHERE user_id = ? AND id = ? AND status = 'fertig'`
		)
		.run(
			b.stopId, b.name, b.lat, b.lon, b.depScheduled, b.depActual, b.track, b.trackScheduled,
			e.stopId, e.name, e.lat, e.lon, e.arrScheduled, e.arrActual, e.track, e.trackScheduled,
			distanceM(t.stops, boardIdx, exitIdx), Date.now(), userId, id
		);
}

/** Lädt die Fahrt der aktiven Check-in neu und übernimmt aktuelle Zeiten und Gleise. */
export async function refreshActive(userId: number): Promise<{ checkin: CheckinRow; trip: TripInfo | null; boardIdx: number; exitIdx: number; error: string | null } | null> {
	const c = activeCheckin(userId);
	if (!c) return null;
	let t: TripInfo;
	try {
		t = await loadTrip(c.trip_id);
	} catch (err) {
		if (!(err instanceof TransitousError)) throw err;
		return { checkin: c, trip: null, boardIdx: -1, exitIdx: -1, error: err.message };
	}
	const boardIdx = findStop(t.stops, c.from_stop_id, c.dep_scheduled, 'dep');
	const exitIdx = c.to_stop_id ? findStop(t.stops, c.to_stop_id, c.arr_scheduled, 'arr', boardIdx + 1) : -1;
	const b = t.stops[boardIdx];
	const e = t.stops[exitIdx];
	getDb()
		.prepare(
			`UPDATE checkins SET
				dep_actual = COALESCE(?, dep_actual), dep_track = COALESCE(?, dep_track),
				arr_actual = COALESCE(?, arr_actual), arr_track = COALESCE(?, arr_track),
				distance_m = COALESCE(?, distance_m), updated_at = ?
			 WHERE id = ?`
		)
		.run(b?.depActual ?? null, b?.track ?? null, e?.arrActual ?? null, e?.track ?? null, b && e ? distanceM(t.stops, boardIdx, exitIdx) : null, Date.now(), c.id);
	return { checkin: activeCheckin(userId)!, trip: t, boardIdx, exitIdx, error: null };
}

/** Ausstieg wählen oder ändern. */
export async function setDestination(userId: number, stopId: string, arrScheduled: string | null): Promise<void> {
	const c = activeCheckin(userId);
	if (!c) throw new CheckinError('Du bist gerade nicht eingecheckt.');
	const t = await loadTrip(c.trip_id);
	const boardIdx = findStop(t.stops, c.from_stop_id, c.dep_scheduled, 'dep');
	const exitIdx = findStop(t.stops, stopId, arrScheduled, 'arr', boardIdx + 1);
	if (boardIdx < 0 || exitIdx <= boardIdx) throw new CheckinError('Dieser Halt liegt nicht hinter deinem Einstieg.');
	const e = t.stops[exitIdx];
	getDb()
		.prepare(
			`UPDATE checkins SET to_stop_id = ?, to_name = ?, to_lat = ?, to_lon = ?, arr_scheduled = ?, arr_actual = ?,
				arr_track = ?, arr_track_scheduled = ?, distance_m = ?, updated_at = ? WHERE id = ?`
		)
		.run(e.stopId, e.name, e.lat, e.lon, e.arrScheduled, e.arrActual, e.track, e.trackScheduled, distanceM(t.stops, boardIdx, exitIdx), Date.now(), c.id);
}

/** Auschecken: Fahrt wird als abgeschlossen gespeichert. Braucht einen Ausstieg. */
export function checkOut(userId: number, auto = false): CheckinRow {
	const c = activeCheckin(userId);
	if (!c) throw new CheckinError('Du bist gerade nicht eingecheckt.');
	if (!c.to_stop_id) throw new CheckinError('Bitte zuerst den Ausstieg wählen.');
	const now = Date.now();
	getDb().prepare(`UPDATE checkins SET status = 'fertig', auto_checkout = ?, checked_out_at = ?, updated_at = ? WHERE id = ?`).run(auto ? 1 : 0, now, now, c.id);
	return { ...c, status: 'fertig', auto_checkout: auto ? 1 : 0, checked_out_at: now };
}

/** Check-in rückgängig: die aktive Fahrt wird komplett verworfen (nicht gespeichert). */
export function undoCheckin(userId: number): boolean {
	return getDb().prepare(`DELETE FROM checkins WHERE user_id = ? AND status = 'aktiv'`).run(userId).changes > 0;
}

export function setNote(userId: number, note: string): void {
	getDb().prepare(`UPDATE checkins SET note = ?, updated_at = ? WHERE user_id = ? AND status = 'aktiv'`).run(note.slice(0, 1000), Date.now(), userId);
}

/** Checkt alle aus, deren Ankunft mehr als 30 Minuten zurückliegt. Holt vorher die letzten Echtzeitdaten. */
export async function autoCheckoutDue(onlyUser?: number): Promise<number> {
	const limit = new Date(Date.now() - AUTO_CHECKOUT_MIN * 60_000).toISOString();
	const rows = getDb()
		.prepare(
			`SELECT user_id FROM checkins WHERE status = 'aktiv' AND to_stop_id IS NOT NULL
			   AND COALESCE(arr_actual, arr_scheduled) < ? ${onlyUser ? 'AND user_id = ?' : ''}`
		)
		.all(...(onlyUser ? [limit, onlyUser] : [limit])) as { user_id: number }[];
	let done = 0;
	for (const r of rows) {
		try {
			await refreshActive(r.user_id);
		} catch (err) {
			console.warn('[checkin] Aktualisierung vor Auto-Checkout fehlgeschlagen:', (err as Error).message);
		}
		const c = activeCheckin(r.user_id);
		if (c && c.to_stop_id && (c.arr_actual ?? c.arr_scheduled)! < limit) {
			checkOut(r.user_id, true);
			done++;
		}
	}
	if (done) console.log(`[checkin] ${done} Fahrt(en) automatisch ausgecheckt`);
	return done;
}
