import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { deleteSubscription, saveSubscription, validEndpoint, vapidKeys } from '#lib/server/push.ts';

/** Öffentlicher Schlüssel für pushManager.subscribe() */
export const GET: RequestHandler = () => json({ publicKey: vapidKeys().publicKey }, { headers: { 'cache-control': 'no-store' } });

const B64URL = /^[A-Za-z0-9_-]{10,200}={0,2}$/;

/** Gerät anmelden */
export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	const endpoint = validEndpoint(body?.endpoint);
	const p256dh = body?.keys?.p256dh;
	const auth = body?.keys?.auth;
	if (!endpoint || typeof p256dh !== 'string' || typeof auth !== 'string' || !B64URL.test(p256dh) || !B64URL.test(auth))
		return json({ error: 'Ungültiges Abo.' }, { status: 400 });
	const label = typeof body?.label === 'string' ? body.label : '';
	saveSubscription(locals.user!.id, endpoint, p256dh, auth, label);
	return json({ ok: true });
};

/** Gerät abmelden */
export const DELETE: RequestHandler = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	if (typeof body?.endpoint === 'string') deleteSubscription(locals.user!.id, body.endpoint);
	return json({ ok: true });
};
