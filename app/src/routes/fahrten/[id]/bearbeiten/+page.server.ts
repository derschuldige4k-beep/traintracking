import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { CheckinError, findStop, setTripStops } from '#lib/server/checkins.ts';
import { trip as loadTrip, TransitousError } from '#lib/server/transitous.ts';
import { formValues, getTrip, parseTripForm, updateTrip } from '#lib/server/trips.ts';

const idOf = (v: string) => {
	const n = Number(v);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export const load: PageServerLoad = async ({ params, locals }) => {
	const id = idOf(params.id);
	const t = id ? getTrip(locals.user!.id, id) : null;
	if (!t) error(404, 'Diese Fahrt gibt es nicht.');

	// Halteliste, falls die Fahrplanauskunft die Fahrt noch kennt.
	let stops: { key: string; name: string; dep: string | null; arr: string | null }[] = [];
	let board = '';
	let exit = '';
	if (t.provider === 'transitous') {
		try {
			const info = await loadTrip(t.trip_id);
			stops = info.stops.map((s) => ({ key: JSON.stringify([s.stopId, s.depScheduled, s.arrScheduled]), name: s.name, dep: s.depScheduled, arr: s.arrScheduled }));
			const b = findStop(info.stops, t.from_stop_id, t.dep_scheduled, 'dep');
			const e = t.to_stop_id ? findStop(info.stops, t.to_stop_id, t.arr_scheduled, 'arr', b + 1) : -1;
			board = stops[b]?.key ?? '';
			exit = stops[e]?.key ?? '';
		} catch (e) {
			if (!(e instanceof TransitousError)) throw e;
		}
	}
	return { id: t.id, values: formValues(t), stops, board, exit };
};

export const actions: Actions = {
	speichern: async ({ params, request, locals }) => {
		const id = idOf(params.id);
		const form = await request.formData();
		const r = parseTripForm(form);
		if ('error' in r) return fail(400, { message: r.error, values: Object.fromEntries([...form].map(([k, v]) => [k, String(v)])) });
		if (!id || !updateTrip(locals.user!.id, id, r.fields)) return fail(404, { message: 'Fahrt nicht gefunden.', values: null });
		redirect(303, `/fahrten/${id}?gespeichert`);
	},
	halte: async ({ params, request, locals }) => {
		const id = idOf(params.id);
		const t = id ? getTrip(locals.user!.id, id) : null;
		if (!t) return fail(404, { message: 'Fahrt nicht gefunden.', values: null });
		const form = await request.formData();
		const parse = (k: string): [string, string | null, string | null] | null => {
			try {
				const v = JSON.parse(String(form.get(k) ?? ''));
				return Array.isArray(v) && typeof v[0] === 'string' ? [v[0], v[1] ?? null, v[2] ?? null] : null;
			} catch {
				return null;
			}
		};
		const b = parse('board');
		const e = parse('exit');
		if (!b || !e) return fail(400, { message: 'Bitte Ein- und Ausstieg wählen.', values: null });
		try {
			const info = await loadTrip(t.trip_id);
			const bi = findStop(info.stops, b[0], b[1], 'dep');
			const ei = findStop(info.stops, e[0], e[2], 'arr', bi + 1);
			if (bi < 0 || ei < 0) return fail(400, { message: 'Der Ausstieg muss nach dem Einstieg liegen.', values: null });
			setTripStops(locals.user!.id, t.id, info, bi, ei);
		} catch (err) {
			if (err instanceof CheckinError || err instanceof TransitousError) return fail(400, { message: err.message, values: null });
			throw err;
		}
		redirect(303, `/fahrten/${t.id}?gespeichert`);
	}
};
