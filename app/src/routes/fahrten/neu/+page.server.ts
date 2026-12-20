import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { createManualTrip, parseTripForm } from '#lib/server/trips.ts';

export const load: PageServerLoad = () => ({
	values: { line: '', number: '', category: 'regio', agency: '', direction: '', from_name: '', to_name: '', dep_scheduled: '', dep_actual: '', arr_scheduled: '', arr_actual: '', dep_track: '', arr_track: '', km: '', note: '' }
});

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const form = await request.formData();
		const r = parseTripForm(form);
		if ('error' in r) return fail(400, { message: r.error, values: Object.fromEntries([...form].map(([k, v]) => [k, String(v)])) });
		const id = createManualTrip(locals.user!.id, r.fields);
		redirect(303, `/fahrten/${id}?gespeichert`);
	}
};
