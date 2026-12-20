import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { computeDticket, getConfig, setConfig, setRoutePrice, type DtConfig } from '#lib/server/dticket.ts';
import { berlinYear, tripYears } from '#lib/server/trips.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const userId = locals.user!.id;
	const years = tripYears(userId);
	const asked = Number(url.searchParams.get('jahr'));
	const year = years.includes(asked) ? asked : (years[0] ?? berlinYear(new Date().toISOString()));
	return { years, year, ...computeDticket(userId, year) };
};

/** „12,90“ oder „12.90“ → 1290; leer → null */
function cents(v: FormDataEntryValue | null, max = 100000): number | null | undefined {
	const s = String(v ?? '').trim().replace(',', '.');
	if (s === '') return null;
	const n = Number(s);
	if (!Number.isFinite(n) || n < 0 || n * 100 > max) return undefined;
	return Math.round(n * 100);
}
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const actions: Actions = {
	einstellungen: async ({ request, locals }) => {
		const f = await request.formData();
		const mode = String(f.get('mode'));
		const since = String(f.get('since') ?? '');
		const until = String(f.get('until') ?? '');
		const own = cents(f.get('own'), 100000);
		const min = cents(f.get('min'), 5000);
		const base = cents(f.get('base'), 5000);
		const perKm = cents(f.get('perkm'), 500);
		if (!['standard', 'job', 'eigen'].includes(mode)) return fail(400, { message: 'Unbekannte Ticketart.' });
		if (!MONTH.test(since) || (until && !MONTH.test(until)) || (until && until < since)) return fail(400, { message: 'Bitte gültige Monate angeben (bis nicht vor seit).' });
		if (own === undefined || min === undefined || base === undefined || perKm === undefined) return fail(400, { message: 'Bitte gültige Beträge angeben.' });
		if (mode === 'eigen' && !own) return fail(400, { message: 'Bitte deinen Monatspreis angeben.' });
		const old = getConfig(locals.user!.id);
		const c: DtConfig = {
			mode: mode as DtConfig['mode'],
			ownCents: own ?? old.ownCents,
			since,
			until: until || null,
			minCents: min ?? old.minCents,
			baseCents: base ?? old.baseCents,
			perKmCents: perKm ?? old.perKmCents
		};
		setConfig(locals.user!.id, c);
		return { ok: 'einstellungen' };
	},
	strecke: async ({ request, locals }) => {
		const f = await request.formData();
		const from = String(f.get('from') ?? '').slice(0, 200);
		const to = String(f.get('to') ?? '').slice(0, 200);
		const c = cents(f.get('preis'), 50000);
		if (!from || !to || c === undefined) return fail(400, { message: 'Bitte einen gültigen Preis angeben (bis 500 €).' });
		setRoutePrice(locals.user!.id, from, to, c);
		return { ok: 'strecke' };
	}
};
