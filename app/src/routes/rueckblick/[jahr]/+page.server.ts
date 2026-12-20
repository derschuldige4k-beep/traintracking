import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { computeWrapped } from '#lib/server/wrapped.ts';

export const load: PageServerLoad = ({ params, locals }) => {
	const year = Number(params.jahr);
	if (!Number.isInteger(year) || year < 1990 || year > 2100) error(404, 'Unbekanntes Jahr.');
	const w = computeWrapped(locals.user!.id, year);
	if (w.count === 0) error(404, `Für ${year} gibt es keine Fahrten.`);
	return { w };
};
