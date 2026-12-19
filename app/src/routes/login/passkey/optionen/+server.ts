import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isRateLimited } from '#lib/server/auth.ts';
import { beginLogin } from '#lib/server/passkeys.ts';

export const POST: RequestHandler = async ({ cookies, getClientAddress }) => {
	if (isRateLimited(getClientAddress())) {
		return json({ message: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' }, { status: 429 });
	}
	return json(await beginLogin(cookies));
};
