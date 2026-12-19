import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { findUserById, isRateLimited, recordFailure, verifyPassword } from '#lib/server/auth.ts';
import { beginRegistration } from '#lib/server/passkeys.ts';
import { checkSecondFactor } from '#lib/server/twofactor.ts';

// Schritt 1 beim Hinzufügen eines Passkeys: Passwort (und ggf. 2FA-Code) prüfen, dann Optionen fürs Gerät liefern.
// So kann niemand mit einer fremden, offenen Sitzung heimlich einen eigenen Passkey hinterlegen.
export const POST: RequestHandler = async ({ request, cookies, locals, getClientAddress }) => {
	const ip = getClientAddress();
	if (isRateLimited(ip)) return json({ message: 'Zu viele Fehlversuche. Bitte später erneut versuchen.' }, { status: 429 });

	const body = (await request.json().catch(() => ({}))) as { password?: string; code?: string };
	const user = findUserById(locals.user!.id)!;

	const passwordOk = await verifyPassword(user.password_hash, String(body.password ?? ''));
	const codeOk = !user.totp_secret || checkSecondFactor(user.id, String(body.code ?? '')).ok;
	if (!passwordOk || !codeOk) {
		recordFailure(ip);
		return json({ message: user.totp_secret ? 'Passwort oder Code ist falsch.' : 'Das Passwort ist falsch.' }, { status: 400 });
	}

	return json(await beginRegistration(cookies, user.id));
};
