import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { AUTO_CHECKOUT_MIN, autoCheckoutDue, checkOut, CheckinError, refreshActive, routeBetween, setDestination, setNote, undoCheckin } from '#lib/server/checkins.ts';
import { TransitousError } from '#lib/server/transitous.ts';
import { isoTime, stopId } from '#lib/server/validate.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const userId = locals.user!.id;
	await autoCheckoutDue(userId);
	const r = await refreshActive(userId);
	if (!r) redirect(303, '/');
	return {
		checkin: r.checkin,
		trip: r.trip ? { category: r.trip.category, cancelled: r.trip.cancelled, realtime: r.trip.realtime } : null,
		stops: r.trip?.stops ?? [],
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
	rueckgaengig: async ({ locals }) => {
		undoCheckin(locals.user!.id);
		redirect(303, '/?fahrt=verworfen');
	},
	notiz: async ({ request, locals }) => {
		const form = await request.formData();
		setNote(locals.user!.id, String(form.get('notiz') ?? '').trim());
		return { message: null, saved: 'notiz' };
	}
};
