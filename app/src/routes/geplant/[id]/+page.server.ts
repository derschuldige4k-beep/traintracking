import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getPlan, resolvePlan } from '#lib/server/plans.ts';

// Geplante Fahrt antippen: echte Abfahrt suchen und direkt zur Fahrt-Seite (Einchecken bzw. Nachtragen) weiterleiten.
export const load: PageServerLoad = async ({ params, locals }) => {
	const id = Number(params.id);
	const plan = Number.isSafeInteger(id) && id > 0 ? getPlan(locals.user!.id, id) : null;
	if (!plan) error(404, 'Diese geplante Fahrt gibt es nicht.');
	if (plan.status === 'erledigt' && plan.checkin_id) redirect(303, `/fahrten/${plan.checkin_id}`);

	const target = await resolvePlan(plan);
	if (target.kind === 'fahrt') {
		const q = new URLSearchParams({ trip: target.tripId, stop: target.stopId, time: target.scheduled, plan: String(plan.id) });
		if (target.ziel) {
			q.set('zlat', String(target.ziel.lat));
			q.set('zlon', String(target.ziel.lon));
		}
		redirect(303, `/fahrt?${q}`);
	}
	return { plan, target };
};
