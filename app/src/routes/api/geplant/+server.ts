import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addPlans } from '#lib/server/plans.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = (await request.json().catch(() => null)) as { plans?: unknown } | null;
	if (!Array.isArray(body?.plans) || body.plans.length === 0 || body.plans.length > 50) return json({ message: 'Ungültige Daten.' }, { status: 400 });
	return json(addPlans(locals.user!.id, body.plans));
};
