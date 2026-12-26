import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { berlinYear, deleteTrip, getTrip, updateTripNote } from '#lib/server/trips.ts';
import { backfillGeometry } from '#lib/server/checkins.ts';
import { listClaims } from '#lib/server/claims.ts';

const idOf = (v: string) => {
	const n = Number(v);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const id = idOf(params.id);
	let trip = id ? getTrip(locals.user!.id, id) : null;
	if (!trip) error(404, 'Diese Fahrt gibt es nicht.');
	// Streckenverlauf und Zwischenhalte nachladen, falls noch nicht versucht
	if ((trip.geometry === null || trip.stops === null) && trip.provider === 'transitous') {
		await backfillGeometry(locals.user!.id, 1, trip.id).catch(() => 0);
		trip = getTrip(locals.user!.id, trip.id)!;
	}
	const claim = listClaims(locals.user!.id).find((c) => c.id === trip!.id) ?? null;
	return { trip, claim, saved: url.searchParams.has('gespeichert') };
};

export const actions: Actions = {
	notiz: async ({ params, request, locals }) => {
		const id = idOf(params.id);
		const form = await request.formData();
		if (!id || !updateTripNote(locals.user!.id, id, String(form.get('notiz') ?? '').trim())) return fail(404, { message: 'Fahrt nicht gefunden.' });
		return { saved: true };
	},
	loeschen: async ({ params, locals }) => {
		const id = idOf(params.id);
		const trip = id ? getTrip(locals.user!.id, id) : null;
		if (!trip || !deleteTrip(locals.user!.id, trip.id)) return fail(404, { message: 'Fahrt nicht gefunden.' });
		redirect(303, `/fahrten?jahr=${berlinYear(trip.dep_scheduled)}&geloescht`);
	}
};
