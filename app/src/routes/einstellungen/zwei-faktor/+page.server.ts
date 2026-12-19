import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { activateTotp, findUserById, generateRecoveryCodes, setPendingTotp } from '#lib/server/auth.ts';
import { formatSecret, generateSecret, otpauthUrl, qrSvg, verifyTotp } from '#lib/server/totp.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const user = findUserById(locals.user!.id)!;
	// Bereits aktiv: nicht umleiten, sonst wären die gerade erzeugten Wiederherstellungscodes weg.
	if (user.totp_secret) return { enabled: true as const, qr: '', secret: '' };

	// Vorläufiges Geheimnis: wird erst aktiv, wenn ein gültiger Code bestätigt wurde.
	let secret = user.totp_pending_secret;
	if (!secret) {
		secret = generateSecret();
		setPendingTotp(user.id, secret);
	}

	return {
		enabled: false as const,
		qr: await qrSvg(otpauthUrl(secret, user.username)),
		secret: formatSecret(secret)
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const user = findUserById(locals.user!.id)!;
		if (user.totp_secret) redirect(303, '/einstellungen');
		if (!user.totp_pending_secret) return fail(400, { message: 'Bitte die Seite neu laden und erneut scannen.' });

		const form = await request.formData();
		const code = String(form.get('code') ?? '');
		const step = verifyTotp(user.totp_pending_secret, code, 0);
		if (step === null) {
			return fail(400, { message: 'Der Code stimmt nicht. Prüfe, ob die Uhrzeit auf dem Handy stimmt, und versuche es erneut.' });
		}

		activateTotp(user.id, user.totp_pending_secret, step);
		const codes = generateRecoveryCodes(user.id);
		console.log(`[auth] Zwei-Faktor für Benutzer ${user.username} aktiviert`);
		return { codes };
	}
};
