import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { activeCheckin, addPastTrip, checkIn, CheckinError, findStop } from '#lib/server/checkins.ts';
import { markPlanDone } from '#lib/server/plans.ts';
import { trip, TransitousError } from '#lib/server/transitous.ts';
import { coords, isoTime, stopId, tripId } from '#lib/server/validate.ts';

function params(get: (k: string) => FormDataEntryValue | string | null) {
	const t = tripId(get('trip'));
	const s = stopId(get('stop'));
	const time = isoTime(get('time'));
	if (!t || !s || !time) return null;
	return { t, s, time };
}

export const load: PageServerLoad = async ({ url, locals }) => {
	const p = params((k) => url.searchParams.get(k));
	if (!p) error(400, 'Fahrt fehlt oder ist ungültig.');

	const active = activeCheckin(locals.user!.id);
	const activeInfo = active ? { line: active.line, direction: active.direction } : null;
	try {
		const t = await trip(p.t);
		const boardIdx = findStop(t.stops, p.s, p.time, 'dep');
		// Ausstieg vorauswählen (z. B. aus einem Vorschlag): nächster Halt hinter dem Einstieg im Umkreis von 600 m
		let zielKey: string | null = null;
		const z = url.searchParams.has('zlat') ? coords(url.searchParams.get('zlat'), url.searchParams.get('zlon')) : null;
		if (z && boardIdx >= 0) {
			let best = -1;
			let bestD = 600;
			t.stops.forEach((s, i) => {
				if (i <= boardIdx || s.cancelled || s.noExit || !s.arrScheduled) return;
				const k = Math.cos((z.lat * Math.PI) / 180);
				const d = Math.hypot((s.lat - z.lat) * 111320, (s.lon - z.lon) * 111320 * k);
				if (d < bestD) {
					bestD = d;
					best = i;
				}
			});
			if (best >= 0) zielKey = JSON.stringify([t.stops[best].stopId, t.stops[best].arrScheduled]);
		}
		return { query: p, plan: url.searchParams.get('plan'), trip: t, boardIdx, zielKey, active: activeInfo, error: boardIdx < 0 ? 'Der Einstiegshalt wurde in dieser Fahrt nicht gefunden.' : null };
	} catch (e) {
		if (!(e instanceof TransitousError)) throw e;
		return { query: p, plan: url.searchParams.get('plan'), trip: null, boardIdx: -1, zielKey: null, active: activeInfo, error: e.message };
	}
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const form = await request.formData();
		const p = params((k) => form.get(k));
		if (!p) return fail(400, { message: 'Fahrt fehlt oder ist ungültig.' });

		// Ausstieg (optional) kommt als JSON [Halt-Kennung, Planankunft].
		let exit: [string, string | null] | null = null;
		const raw = form.get('ziel');
		if (raw) {
			try {
				const v = JSON.parse(String(raw));
				const id = stopId(v?.[0]);
				if (id) exit = [id, isoTime(v?.[1])];
			} catch {
				/* ungültig → ohne Ausstieg */
			}
		}

		let savedId: number | null = null;
		const planNum = Number(form.get('plan'));
		const planId = Number.isSafeInteger(planNum) && planNum > 0 ? planNum : null;
		try {
			const t = await trip(p.t);
			const boardIdx = findStop(t.stops, p.s, p.time, 'dep');
			if (boardIdx < 0) return fail(400, { message: 'Der Einstiegshalt wurde in dieser Fahrt nicht gefunden.' });
			const exitIdx = exit ? findStop(t.stops, exit[0], exit[1], 'arr', boardIdx + 1) : null;
			if (exitIdx !== null && exitIdx < 0) return fail(400, { message: 'Der gewählte Ausstieg wurde nicht gefunden.' });
			if (form.get('modus') === 'nachtragen') {
				if (exitIdx === null) return fail(400, { message: 'Zum Nachtragen bitte den Ausstieg wählen.' });
				savedId = addPastTrip(locals.user!.id, t, boardIdx, exitIdx);
				if (planId) markPlanDone(locals.user!.id, planId, savedId);
			} else {
				const id = checkIn(locals.user!.id, t, boardIdx, exitIdx);
				if (planId) markPlanDone(locals.user!.id, planId, id);
			}
		} catch (e) {
			if (e instanceof CheckinError || e instanceof TransitousError) return fail(400, { message: e.message });
			throw e;
		}
		redirect(303, savedId ? `/fahrten/${savedId}?gespeichert` : '/unterwegs');
	}
};
