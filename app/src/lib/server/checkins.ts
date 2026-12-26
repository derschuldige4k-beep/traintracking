import type { StoredStop } from '../via.ts';
import { getDb } from './db.ts';
import { trip as loadTrip, TransitousError, type TripInfo, type TripStop } from './transitous.ts';
import { encodePolyline, lengthM, nearestIndex, simplify, type LatLon } from '../polyline.ts';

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
	from_lat: number | null;
	from_lon: number | null;
	from_station_id: string | null;
	dep_scheduled: string;
	dep_actual: string | null;
	dep_track: string | null;
	dep_track_scheduled: string | null;
	to_stop_id: string | null;
	to_name: string | null;
	to_lat: number | null;
	to_lon: number | null;
	to_station_id: string | null;
	rt_at: number | null;
	arr_scheduled: string | null;
	arr_actual: string | null;
	arr_track: string | null;
	arr_track_scheduled: string | null;
	distance_m: number | null;
	geometry: string | null;
	stops: string | null;
	dep_manual: number;
	arr_manual: number;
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

/**
 * Streckenverlauf zwischen zwei Halten: aus der Geometrie der Fahrt, sonst Luftlinie von Halt zu Halt.
 * Liefert die Länge in Metern und die vereinfachte Linie als Polyline (Genauigkeit 5).
 */
export function routeBetween(t: TripInfo, a: number, b: number): { distance: number; geometry: string } {
	const stops = t.stops.slice(a, b + 1).map((s) => [s.lat, s.lon] as LatLon);
	let line: LatLon[] = stops;
	if (t.shape.length > 1) {
		// Jeden Halt der Reihe nach auf der Linie suchen, damit Schleifen nicht übersprungen werden.
		let idx = nearestIndex(t.shape, stops[0]);
		const start = idx;
		for (const p of stops.slice(1)) idx = nearestIndex(t.shape, p, idx);
		const seg = t.shape.slice(start, idx + 1);
		// Plausibel? (nicht kürzer als die Luftlinie, nicht mehr als dreimal so lang)
		const direct = lengthM(stops);
		const len = lengthM(seg);
		if (seg.length > 1 && len >= direct * 0.95 && len <= direct * 3 + 2000) line = [stops[0], ...seg, stops.at(-1)!];
	}
	return { distance: Math.round(lengthM(line)), geometry: encodePolyline(simplify(line, 8)) };
}

/** Zwischenhalte (ohne Ein- und Ausstieg) als JSON fürs Speichern. Echtzeit eines älteren Stands bleibt erhalten, wenn die neue Abfrage keine mehr liefert. */
export function stopsBetween(t: TripInfo, a: number, b: number, previous?: string | null): string {
	let old = new Map<string, StoredStop>();
	try {
		if (previous) old = new Map((JSON.parse(previous) as StoredStop[]).map((s) => [s.i, s]));
	} catch {
		/* ungültig, neu aufbauen */
	}
	const list: StoredStop[] = t.stops.slice(a + 1, b).map((s) => {
		const o = old.get(s.stopId);
		const st: StoredStop = { i: s.stopId, n: s.name, a: s.arrScheduled, aa: s.arrActual ?? o?.aa ?? null, d: s.depScheduled, da: s.depActual ?? o?.da ?? null, t: s.track ?? o?.t ?? null };
		if (s.trackScheduled && s.trackScheduled !== st.t) st.ts = s.trackScheduled;
		if (s.cancelled) st.x = 1;
		return st;
	});
	return JSON.stringify(list);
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

	const route = e ? routeBetween(t, boardIdx, exitIdx!) : null;
	const now = Date.now();
	const res = getDb()
		.prepare(
			`INSERT INTO checkins (user_id, status, trip_id, line, number, category, agency, direction,
				from_stop_id, from_name, from_lat, from_lon, dep_scheduled, dep_actual, dep_track, dep_track_scheduled,
				to_stop_id, to_name, to_lat, to_lon, arr_scheduled, arr_actual, arr_track, arr_track_scheduled, distance_m, geometry, stops,
				from_station_id, to_station_id, checked_in_at, checked_out_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			userId, status, t.tripId, t.line, t.number, t.category, t.agency, t.direction,
			b.stopId, b.name, b.lat, b.lon, b.depScheduled, b.depActual, b.track, b.trackScheduled,
			e?.stopId ?? null, e?.name ?? null, e?.lat ?? null, e?.lon ?? null, e?.arrScheduled ?? null, e?.arrActual ?? null, e?.track ?? null, e?.trackScheduled ?? null,
			route?.distance ?? null, route?.geometry ?? null, e ? stopsBetween(t, boardIdx, exitIdx!) : null,
			b.parentId ?? b.stopId, e ? (e.parentId ?? e.stopId) : null,
			now, status === 'fertig' ? now : null, now
		);
	return Number(res.lastInsertRowid);
}

/** Einchecken. Ausstieg ist optional und kann später gewählt werden. */
export function checkIn(userId: number, t: TripInfo, boardIdx: number, exitIdx: number | null): number {
	if (activeCheckin(userId)) throw new CheckinError('Du bist bereits eingecheckt. Bitte erst auschecken oder den Check-in rückgängig machen.');
	const id = insertTrip(userId, t, boardIdx, exitIdx, 'aktiv');
	console.log(`[checkin] Eingecheckt: ${t.line} ab ${t.stops[boardIdx]?.name ?? '?'}${exitIdx !== null && t.stops[exitIdx] ? ` bis ${t.stops[exitIdx].name}` : ''}`);
	return id;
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
				distance_m = ?, geometry = ?, stops = ?, from_station_id = ?, to_station_id = ?, updated_at = ? WHERE user_id = ? AND id = ? AND status = 'fertig'`
		)
		.run(
			b.stopId, b.name, b.lat, b.lon, b.depScheduled, b.depActual, b.track, b.trackScheduled,
			e.stopId, e.name, e.lat, e.lon, e.arrScheduled, e.arrActual, e.track, e.trackScheduled,
			...Object.values(routeBetween(t, boardIdx, exitIdx)), stopsBetween(t, boardIdx, exitIdx), b.parentId ?? b.stopId, e.parentId ?? e.stopId, Date.now(), userId, id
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
	const route = b && e ? routeBetween(t, boardIdx, exitIdx) : null;
	logChanges(c, c.dep_manual ? null : (b?.depActual ?? null), b?.track ?? null, c.arr_manual ? null : (e?.arrActual ?? null), e?.track ?? null);
	getDb()
		.prepare(
			`UPDATE checkins SET
				dep_actual = CASE WHEN dep_manual = 1 THEN dep_actual ELSE COALESCE(?, dep_actual) END, dep_track = COALESCE(?, dep_track),
				arr_actual = CASE WHEN arr_manual = 1 THEN arr_actual ELSE COALESCE(?, arr_actual) END, arr_track = COALESCE(?, arr_track),
				distance_m = COALESCE(?, distance_m), geometry = COALESCE(?, geometry), stops = COALESCE(?, stops), updated_at = ?, rt_at = ?
			 WHERE id = ?`
		)
		.run(
			b?.depActual ?? null, b?.track ?? null, e?.arrActual ?? null, e?.track ?? null, route?.distance ?? null, route?.geometry ?? null,
			b && e ? stopsBetween(t, boardIdx, exitIdx, c.stops) : null, Date.now(), Date.now(), c.id
		);
	const now = activeCheckin(userId)!;
	// Von Hand erfasste Zeiten auch in der Halteliste zeigen (Kopie, die Fahrt selbst liegt im Zwischenspeicher)
	if ((now.dep_manual && b) || (now.arr_manual && e)) {
		t = {
			...t,
			stops: t.stops.map((s, i) =>
				i === boardIdx && now.dep_manual ? { ...s, depActual: now.dep_actual } : i === exitIdx && now.arr_manual ? { ...s, arrActual: now.arr_actual } : s
			)
		};
	}
	return { checkin: now, trip: t, boardIdx, exitIdx, error: null };
}

/** Abfahrt oder Ankunft der laufenden Fahrt selbst festlegen (iso = null: wieder die Echtzeit verwenden). */
export function setManualTime(userId: number, which: 'dep' | 'arr', iso: string | null): void {
	const c = activeCheckin(userId);
	if (!c) throw new CheckinError('Du bist gerade nicht eingecheckt.');
	const plan = which === 'dep' ? c.dep_scheduled : c.arr_scheduled;
	if (!plan) throw new CheckinError('Bitte zuerst den Ausstieg wählen.');
	if (iso) {
		const ms = Date.parse(iso);
		if (Math.abs(ms - Date.parse(plan)) > 12 * 3600_000) throw new CheckinError('Die Zeit liegt zu weit von der Planzeit entfernt.');
		if (which === 'arr' && ms < Date.parse(c.dep_actual ?? c.dep_scheduled) - 60_000) throw new CheckinError('Die Ankunft kann nicht vor der Abfahrt liegen.');
		if (which === 'dep' && c.arr_manual && c.arr_actual && ms > Date.parse(c.arr_actual)) throw new CheckinError('Die Abfahrt kann nicht nach der Ankunft liegen.');
	}
	const col = which === 'dep' ? 'dep' : 'arr';
	getDb()
		.prepare(`UPDATE checkins SET ${col}_actual = ?, ${col}_manual = ?, updated_at = ? WHERE id = ?`)
		.run(iso, iso ? 1 : 0, Date.now(), c.id);
	const what = which === 'dep' ? `Abfahrt in ${c.from_name}` : `Ankunft in ${c.to_name}`;
	console.log(iso ? `[checkin] ${what} selbst erfasst: ${hmFmt.format(new Date(iso))} (${fmtLate(lateBy(plan, iso))})` : `[checkin] ${what}: wieder Echtzeit`);
}

const hmFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const lateBy = (plan: string | null, actual: string | null) => (plan && actual ? Math.floor(Date.parse(actual) / 60000) - Math.floor(Date.parse(plan) / 60000) : null);
const fmtLate = (m: number | null) => (m === null ? 'ohne Echtzeit' : m === 0 ? 'pünktlich' : m > 0 ? `+${m}` : `${m}`);

/** Schreibt ins Protokoll, wenn sich Verspätung oder Gleis der laufenden Fahrt ändern. */
function logChanges(c: CheckinRow, dep: string | null, depTrack: string | null, arr: string | null, arrTrack: string | null) {
	const tag = `[echtzeit] ${c.line}${c.number && !c.line.includes(c.number) ? ` (${c.number})` : ''}`;
	const d0 = lateBy(c.dep_scheduled, c.dep_actual), d1 = lateBy(c.dep_scheduled, dep);
	if (d1 !== null && d1 !== d0) console.log(`${tag}: Abfahrt ${hmFmt.format(new Date(c.dep_scheduled))} in ${c.from_name} jetzt ${fmtLate(d1)} (vorher ${fmtLate(d0)})`);
	if (depTrack && c.dep_track && depTrack !== c.dep_track) console.log(`${tag}: Abfahrt jetzt Gl. ${depTrack} (vorher ${c.dep_track})`);
	if (c.to_stop_id && c.arr_scheduled) {
		const a0 = lateBy(c.arr_scheduled, c.arr_actual), a1 = lateBy(c.arr_scheduled, arr);
		if (a1 !== null && a1 !== a0) console.log(`${tag}: Ankunft ${hmFmt.format(new Date(c.arr_scheduled))} in ${c.to_name} jetzt ${fmtLate(a1)} (vorher ${fmtLate(a0)})`);
		if (arrTrack && c.arr_track && arrTrack !== c.arr_track) console.log(`${tag}: Ausstieg jetzt Gl. ${arrTrack} (vorher ${c.arr_track})`);
	}
}

/**
 * Hält alle laufenden Fahrten aktuell, auch wenn die App geschlossen ist (wird jede Minute aufgerufen).
 * Rund um Abfahrt und Ankunft (±30 Min.) jede Minute, sonst alle 3 Minuten.
 */
export async function refreshAllActive(now = Date.now()): Promise<number> {
	const rows = getDb()
		.prepare(`SELECT user_id, dep_scheduled, dep_actual, arr_scheduled, arr_actual, rt_at FROM checkins WHERE status = 'aktiv'`)
		.all() as { user_id: number; dep_scheduled: string; dep_actual: string | null; arr_scheduled: string | null; arr_actual: string | null; rt_at: number | null }[];
	let n = 0;
	for (const r of rows) {
		const dep = Date.parse(r.dep_actual ?? r.dep_scheduled);
		const arr = Date.parse(r.arr_actual ?? r.arr_scheduled ?? '');
		const busy = Math.abs(dep - now) < 30 * 60_000 || (Number.isFinite(arr) && Math.abs(arr - now) < 30 * 60_000);
		const every = busy ? 55_000 : 3 * 60_000;
		if (r.rt_at && now - r.rt_at < every) continue;
		try {
			if (await refreshActive(r.user_id)) n++;
		} catch (err) {
			console.warn('[checkin] Echtzeit-Aktualisierung fehlgeschlagen:', (err as Error).message);
		}
	}
	return n;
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
			`UPDATE checkins SET to_stop_id = ?, to_name = ?, to_lat = ?, to_lon = ?, arr_scheduled = ?, arr_actual = ?, arr_manual = 0,
				arr_track = ?, arr_track_scheduled = ?, distance_m = ?, geometry = ?, stops = ?, to_station_id = ?, updated_at = ? WHERE id = ?`
		)
		.run(e.stopId, e.name, e.lat, e.lon, e.arrScheduled, e.arrActual, e.track, e.trackScheduled, ...Object.values(routeBetween(t, boardIdx, exitIdx)), stopsBetween(t, boardIdx, exitIdx, c.stops), e.parentId ?? e.stopId, Date.now(), c.id);
}

/** Auschecken: Fahrt wird als abgeschlossen gespeichert. Braucht einen Ausstieg. */
export function checkOut(userId: number, auto = false): CheckinRow {
	const c = activeCheckin(userId);
	if (!c) throw new CheckinError('Du bist gerade nicht eingecheckt.');
	if (!c.to_stop_id) throw new CheckinError('Bitte zuerst den Ausstieg wählen.');
	const now = Date.now();
	getDb().prepare(`UPDATE checkins SET status = 'fertig', auto_checkout = ?, checked_out_at = ?, updated_at = ? WHERE id = ?`).run(auto ? 1 : 0, now, now, c.id);
	const late = lateBy(c.arr_scheduled, c.arr_actual);
	console.log(`[checkin] ${auto ? 'Automatisch ausgecheckt' : 'Ausgecheckt'}: ${c.line} in ${c.to_name} (Ankunft ${fmtLate(late)})`);
	return { ...c, status: 'fertig', auto_checkout: auto ? 1 : 0, checked_out_at: now };
}

/** Check-in rückgängig: die aktive Fahrt wird komplett verworfen (nicht gespeichert). */
export function undoCheckin(userId: number): boolean {
	const db = getDb();
	const c = activeCheckin(userId);
	if (!c) return false;
	// Eine daraus entstandene geplante Fahrt wieder öffnen
	db.prepare(`UPDATE planned SET status = 'offen', checkin_id = NULL WHERE user_id = ? AND checkin_id = ?`).run(userId, c.id);
	console.log(`[checkin] Check-in rückgängig: ${c.line} ab ${c.from_name}`);
	return db.prepare(`DELETE FROM checkins WHERE id = ?`).run(c.id).changes > 0;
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

/** Streckenverlauf und Zwischenhalte für ältere Fahrten nachladen, solange die Fahrplanauskunft sie noch kennt. */
export async function backfillGeometry(userId: number, limit = 10, onlyId?: number): Promise<number> {
	const rows = getDb()
		.prepare(
			`SELECT id, trip_id, from_stop_id, dep_scheduled, to_stop_id, arr_scheduled, geometry FROM checkins
			 WHERE user_id = ? AND status = 'fertig' AND provider = 'transitous' AND (geometry IS NULL OR stops IS NULL) AND to_stop_id IS NOT NULL
			 ${onlyId ? 'AND id = ?' : ''} ORDER BY dep_scheduled DESC LIMIT ?`
		)
		.all(...(onlyId ? [userId, onlyId, limit] : [userId, limit])) as {
		id: number;
		trip_id: string;
		from_stop_id: string;
		dep_scheduled: string;
		to_stop_id: string;
		arr_scheduled: string | null;
		geometry: string | null;
	}[];
	let done = 0;
	for (const r of rows) {
		let geometry = '';
		let stops = '';
		let distance: number | null = null;
		try {
			const t = await loadTrip(r.trip_id);
			const a = findStop(t.stops, r.from_stop_id, r.dep_scheduled, 'dep');
			const b = a >= 0 ? findStop(t.stops, r.to_stop_id, r.arr_scheduled, 'arr', a + 1) : -1;
			if (a >= 0 && b > a) {
				({ geometry, distance } = routeBetween(t, a, b));
				stops = stopsBetween(t, a, b);
			}
		} catch (err) {
			if (!(err instanceof TransitousError)) throw err;
			if (err.status === 0 || err.status === 429 || err.status >= 500) break; // später nochmal versuchen
		}
		if (r.geometry === null) getDb().prepare(`UPDATE checkins SET geometry = ?, distance_m = COALESCE(?, distance_m) WHERE id = ?`).run(geometry, distance, r.id);
		getDb().prepare(`UPDATE checkins SET stops = ? WHERE id = ? AND stops IS NULL`).run(stops, r.id);
		if (geometry || stops) done++;
	}
	return done;
}
