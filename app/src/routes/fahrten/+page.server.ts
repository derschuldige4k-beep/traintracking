import type { Actions, PageServerLoad } from './$types';
import { deletePlan, listPlans } from '#lib/server/plans.ts';
import { openClaims } from '#lib/server/claims.ts';
import { berlinYear, computeStats, listTrips, tripYears } from '#lib/server/trips.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const userId = locals.user!.id;
	const years = tripYears(userId);
	const asked = Number(url.searchParams.get('jahr'));
	const all = url.searchParams.get('jahr') === 'alle';
	const year = all ? null : years.includes(asked) ? asked : (years[0] ?? berlinYear(new Date().toISOString()));
	const trips = listTrips(userId, year);
	return {
		years,
		year,
		view: (['statistik', 'geplant'] as const).find((v) => v === url.searchParams.get('ansicht')) ?? ('liste' as const),
		plans: url.searchParams.get('ansicht') === 'geplant' ? listPlans(userId) : [],
		planResult: url.searchParams.get('importiert'),
		claims: openClaims(userId).count,
		deleted: url.searchParams.has('geloescht'),
		trips: trips.map((t) => ({
			id: t.id,
			line: t.line,
			category: t.category,
			agency: t.agency,
			from: t.from_name,
			to: t.to_name ?? '',
			depScheduled: t.dep_scheduled,
			depActual: t.dep_actual,
			arrScheduled: t.arr_scheduled,
			arrActual: t.arr_actual,
			km: (t.distance_m ?? 0) / 1000,
			note: !!t.note
		})),
		stats: computeStats(trips)
	};
};

export const actions: Actions = {
	planLoeschen: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isSafeInteger(id) && id > 0) deletePlan(locals.user!.id, id);
		return { deleted: true };
	}
};
