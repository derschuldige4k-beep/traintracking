import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { AUTO_CHECKOUT_MIN, autoCheckoutDue, checkIn, lastFinished, checkOut, CheckinError, findStop, refreshActive, routeBetween, setDestination, setManualTime, setNote, undoCheckin } from '#lib/server/checkins.ts';
import { badgesOfTrip, newPlaceInfo } from '#lib/server/collect.ts';
import { getDb } from '#lib/server/db.ts';
import { trip, TransitousError } from '#lib/server/transitous.ts';
import { isoTime, stopId, tripId } from '#lib/server/validate.ts';

const RAIL = ['fern', 'regio', 'sbahn'];
// Meldungen nur einmal je Fahrt ins Protokoll schreiben
const loggedAlerts = new Set<string>();

export const load: PageServerLoad = async ({ locals, url }) => {
	const userId = locals.user!.id;
	await autoCheckoutDue(userId);
	const r = await refreshActive(userId);
	if (!r) redirect(303, '/');
	const c = r.checkin;
	const rail = RAIL.includes(c.category);
	const prev = url.searchParams.has('anschluss') ? lastFinished(userId) : null;
	const alerts = (r.trip?.alerts ?? []).filter((a) => {
		if (!a.stopId || !r.trip) return true;
		const i = r.trip.stops.findIndex((s) => s.stopId === a.stopId);
		return i >= r.boardIdx && (r.exitIdx < 0 || i <= r.exitIdx);
	});
	for (const a of alerts) {
		const key = `${c.id}|${a.stopId}|${a.header}`;
		if (loggedAlerts.has(key)) continue;
		if (loggedAlerts.size > 500) loggedAlerts.clear();
		loggedAlerts.add(key);
		console.log(`[meldung] ${c.line}: ${a.stopName ? `${a.stopName}: ` : ''}${a.header}`);
	}
	return {
		// nach dem Umstieg: mit der vorigen Fahrt erreichte Abzeichen
		newBadges: prev ? badgesOfTrip(userId, prev.id).map((b) => ({ id: b.id, icon: b.icon, title: b.title })) : [],
		// „Neuer Bahnhof!“: Einstieg bzw. Ausstieg zum ersten Mal
		newFrom: newPlaceInfo(userId, c.id, c.from_name, c.from_lat, c.from_lon, c.from_stop_id, rail),
		newTo: c.to_stop_id ? newPlaceInfo(userId, c.id, c.to_name ?? '', c.to_lat, c.to_lon, c.to_stop_id, rail) : null,
		checkin: r.checkin,
		trip: r.trip ? { category: r.trip.category, cancelled: r.trip.cancelled, realtime: r.trip.realtime } : null,
		stops: r.trip?.stops ?? [],
		// Hinweise zur Fahrt; Meldungen zu einzelnen Halten nur zwischen Einstieg und Ausstieg
		alerts,
		boardIdx: r.boardIdx,
		exitIdx: r.exitIdx,
		// Streckenverlauf vom Einstieg bis zum Ausstieg (oder Endhalt) für die Karte
		route:
			r.trip && r.boardIdx >= 0 ? routeBetween(r.trip, r.boardIdx, r.exitIdx > r.boardIdx ? r.exitIdx : r.trip.stops.length - 1).geometry : null,
		error: r.error,
		autoCheckoutMin: AUTO_CHECKOUT_MIN,
		fetchedAt: new Date().toISOString()
	};
};

/** „HH:MM“ (Berliner Zeit) in den Zeitpunkt umrechnen, der der Planzeit am nächsten liegt (über Mitternacht hinweg). */
function berlinTimeNear(hhmm: string, ref: string): string | null {
	const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
	if (!m) return null;
	const refMs = Date.parse(ref);
	const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const parts = (ms: number) => Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, Number(p.value)]));
	let best: number | null = null;
	for (const dd of [-1, 0, 1]) {
		const d = parts(refMs + dd * 86_400_000);
		const guess = Date.UTC(d.year, d.month - 1, d.day, Number(m[1]), Number(m[2]));
		const g = parts(guess);
		const offset = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - guess;
		const ms = guess - offset;
		if (best === null || Math.abs(ms - refMs) < Math.abs(best - refMs)) best = ms;
	}
	return best === null ? null : new Date(best).toISOString();
}

function failWith(e: unknown) {
	if (e instanceof CheckinError || e instanceof TransitousError) return fail(400, { message: e.message });
	throw e;
}

export const actions: Actions = {
	ziel: async ({ request, locals }) => {
		const form = await request.formData();
		let id: string | null = null;
		let arr: string | null = null;
		try {
			const v = JSON.parse(String(form.get('ziel') ?? ''));
			id = stopId(v?.[0]);
			arr = isoTime(v?.[1]);
		} catch {
			/* ungültig */
		}
		if (!id) return fail(400, { message: 'Bitte einen Halt wählen.' });
		try {
			await setDestination(locals.user!.id, id, arr);
		} catch (e) {
			return failWith(e);
		}
		return { message: null, saved: 'ziel' };
	},
	auschecken: async ({ locals }) => {
		try {
			checkOut(locals.user!.id);
		} catch (e) {
			return failWith(e);
		}
		redirect(303, '/?fahrt=gespeichert');
	},
	// Anschluss: laufende Fahrt am gewählten Ausstieg beenden und direkt in den Anschluss einchecken
	anschluss: async ({ request, locals }) => {
		const userId = locals.user!.id;
		let pick: unknown[] = [];
		try {
			const v = JSON.parse(String((await request.formData()).get('pick') ?? ''));
			if (Array.isArray(v)) pick = v;
		} catch {
			/* ungültig */
		}
		const t = tripId(pick[0]);
		const s = stopId(pick[1]);
		const time = isoTime(pick[2]);
		if (!t || !s || !time) return fail(400, { message: 'Anschluss fehlt oder ist ungültig.' });
		try {
			const next = await trip(t);
			const boardIdx = findStop(next.stops, s, time, 'dep');
			if (boardIdx < 0) return fail(400, { message: 'Der Halt wurde in dieser Fahrt nicht gefunden.' });
			const db = getDb();
			db.transaction(() => {
				const cur = checkOut(userId);
				// nur am eigenen Ausstieg (gleicher Bahnhof, max. 600 m Fußweg)
				const b = next.stops[boardIdx];
				const k = Math.cos((b.lat * Math.PI) / 180);
				if (cur.to_lat == null || cur.to_lon == null || Math.hypot((b.lat - cur.to_lat) * 111320, (b.lon - cur.to_lon) * 111320 * k) > 600)
					throw new CheckinError('Der Anschluss fährt nicht an deinem Ausstieg ab.');
				checkIn(userId, next, boardIdx, null);
			})();
		} catch (e) {
			return failWith(e);
		}
		redirect(303, '/unterwegs?anschluss');
	},
	rueckgaengig: async ({ locals }) => {
		undoCheckin(locals.user!.id);
		redirect(303, '/?fahrt=verworfen');
	},
	// Abfahrt/Ankunft selbst erfassen: „jetzt“, eine Uhrzeit oder zurück zur Echtzeit
	zeit: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const form = await request.formData();
		const which = form.get('which') === 'arr' ? 'arr' : form.get('which') === 'dep' ? 'dep' : null;
		const mode = String(form.get('mode') ?? '');
		if (!which) return fail(400, { message: 'Ungültige Angabe.' });
		const r = getDb().prepare(`SELECT dep_scheduled, arr_scheduled FROM checkins WHERE user_id = ? AND status = 'aktiv'`).get(userId) as
			| { dep_scheduled: string; arr_scheduled: string | null }
			| undefined;
		let iso: string | null = null;
		if (mode === 'jetzt') iso = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
		else if (mode === 'zeit') {
			const ref = which === 'dep' ? r?.dep_scheduled : r?.arr_scheduled;
			iso = ref ? berlinTimeNear(String(form.get('time') ?? ''), ref) : null;
			if (!iso) return fail(400, { message: 'Bitte eine Uhrzeit angeben.' });
		} else if (mode !== 'echtzeit') return fail(400, { message: 'Ungültige Angabe.' });
		try {
			setManualTime(userId, which, iso);
		} catch (e) {
			return failWith(e);
		}
		return { message: null, saved: 'zeit' };
	},
	notiz: async ({ request, locals }) => {
		const form = await request.formData();
		setNote(locals.user!.id, String(form.get('notiz') ?? '').trim());
		return { message: null, saved: 'notiz' };
	}
};
