import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { activeCheckin, addPastTrip, checkIn, CheckinError, findStop } from '#lib/server/checkins.ts';
import { trip, TransitousError } from '#lib/server/transitous.ts';
import { isoTime, stopId, tripId } from '#lib/server/validate.ts';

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
		return { query: p, trip: t, boardIdx, active: activeInfo, error: boardIdx < 0 ? 'Der Einstiegshalt wurde in dieser Fahrt nicht gefunden.' : null };
	} catch (e) {
		if (!(e instanceof TransitousError)) throw e;
		return { query: p, trip: null, boardIdx: -1, active: activeInfo, error: e.message };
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
		try {
			const t = await trip(p.t);
			const boardIdx = findStop(t.stops, p.s, p.time, 'dep');
			if (boardIdx < 0) return fail(400, { message: 'Der Einstiegshalt wurde in dieser Fahrt nicht gefunden.' });
			const exitIdx = exit ? findStop(t.stops, exit[0], exit[1], 'arr', boardIdx + 1) : null;
			if (exitIdx !== null && exitIdx < 0) return fail(400, { message: 'Der gewählte Ausstieg wurde nicht gefunden.' });
			if (form.get('modus') === 'nachtragen') {
				if (exitIdx === null) return fail(400, { message: 'Zum Nachtragen bitte den Ausstieg wählen.' });
				savedId = addPastTrip(locals.user!.id, t, boardIdx, exitIdx);
			} else {
				checkIn(locals.user!.id, t, boardIdx, exitIdx);
			}
		} catch (e) {
			if (e instanceof CheckinError || e instanceof TransitousError) return fail(400, { message: e.message });
			throw e;
		}
		redirect(303, savedId ? `/fahrten/${savedId}?gespeichert` : '/unterwegs');
	}
};
