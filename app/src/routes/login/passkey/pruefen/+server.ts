import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearFailures, createSession, isRateLimited, recordFailure } from '#lib/server/auth.ts';
import { finishLogin } from '#lib/server/passkeys.ts';

// Ein Passkey mit Fingerabdruck/Gesicht/PIN gilt als beide Faktoren – kein zusätzlicher TOTP-Code nötig.
export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
	const ip = getClientAddress();
	if (isRateLimited(ip)) return json({ message: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' }, { status: 429 });

	const body = (await request.json().catch(() => null)) as { response?: unknown } | null;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const userId = body?.response ? await finishLogin(cookies, body.response as any) : null;

	if (!userId) {
		recordFailure(ip);
		console.warn(`[auth] Fehlgeschlagene Passkey-Anmeldung von ${ip}`);
		return json({ message: 'Dieser Passkey wurde nicht erkannt.' }, { status: 400 });
	}

	clearFailures(ip);
	createSession(cookies, userId, request.headers.get('user-agent'));
	return json({ ok: true });
};
