import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { CLAIM_TICKETS, getDefaultTicket, isClaimStatus, isClaimTicket, listClaims, setDefaultTicket, updateClaim } from '#lib/server/claims.ts';

export const load: PageServerLoad = ({ locals }) => ({
	claims: listClaims(locals.user!.id),
	defaultTicket: getDefaultTicket(locals.user!.id),
	tickets: Object.entries(CLAIM_TICKETS).map(([id, t]) => ({ id, label: t.label }))
});

const idOf = (v: FormDataEntryValue | null) => {
	const n = Number(v);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export const actions: Actions = {
	standard: async ({ request, locals }) => {
		const t = (await request.formData()).get('ticket');
		if (!isClaimTicket(t)) return fail(400, { message: 'Unbekannte Ticketart.' });
		setDefaultTicket(locals.user!.id, t);
		return { ok: true };
	},
	fall: async ({ request, locals }) => {
		const form = await request.formData();
		const id = idOf(form.get('id'));
		if (!id) return fail(400, { message: 'Fahrt fehlt.' });
		const status = form.get('status');
		const ticket = form.get('ticket');
		const priceRaw = form.get('preis');
		let priceCents: number | null | undefined;
		if (priceRaw !== null) {
			const s = String(priceRaw).trim().replace(',', '.');
			if (s === '') priceCents = null;
			else {
				const n = Number(s);
				if (!Number.isFinite(n) || n < 0 || n > 10000) return fail(400, { message: 'Der Preis muss zwischen 0 und 10.000 € liegen.' });
				priceCents = Math.round(n * 100);
			}
		}
		updateClaim(locals.user!.id, id, {
			status: isClaimStatus(status) ? status : undefined,
			ticket: isClaimTicket(ticket) ? ticket : undefined,
			priceCents
		});
		return { ok: true };
	}
};
