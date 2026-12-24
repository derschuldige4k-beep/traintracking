import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '#lib/server/db.ts';
import { domainOf, forgetIcon, setSite, siteFor } from '#lib/server/operators.ts';

export const load: PageServerLoad = ({ locals }) => {
	const rows = getDb()
		.prepare(`SELECT agency AS name, COUNT(*) AS trips, MAX(dep_scheduled) AS last FROM checkins WHERE user_id = ? AND agency IS NOT NULL AND TRIM(agency) != '' GROUP BY agency ORDER BY trips DESC`)
		.all(locals.user!.id) as { name: string; trips: number; last: string }[];
	return { operators: rows.map((r) => ({ ...r, ...siteFor(r.name) })) };
};

export const actions: Actions = {
	website: async ({ request }) => {
		const f = await request.formData();
		const name = String(f.get('name') ?? '').trim().slice(0, 200);
		const raw = String(f.get('website') ?? '').trim();
		if (!name) return fail(400, { message: 'Betreiber fehlt.' });
		if (!raw) {
			setSite(name, null);
			return { ok: name };
		}
		const domain = domainOf(raw);
		if (!domain) return fail(400, { message: `„${raw}“ ist keine gültige Website-Adresse.`, name });
		setSite(name, domain);
		await forgetIcon(domain);
		return { ok: name };
	},
	entfernen: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (name) setSite(name, null);
		return { ok: name };
	},
	neuLaden: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '');
		const d = siteFor(name).domain;
		if (d) await forgetIcon(d);
		return { ok: name };
	}
};
