import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	clearFailures,
	createChallenge,
	createSession,
	findUserByName,
	isRateLimited,
	recordFailure,
	userCount,
	verifyPassword
} from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ locals }) => {
	if (userCount() === 0) redirect(303, '/setup');
	if (locals.user) redirect(303, '/');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const ip = getClientAddress();
		if (isRateLimited(ip)) {
			return fail(429, { username: '', message: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' });
		}

		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');

		const user = username ? findUserByName(username) : undefined;
		const ok = await verifyPassword(user?.password_hash ?? null, password);

		if (!user || !ok) {
			recordFailure(ip);
			console.warn(`[auth] Fehlgeschlagene Anmeldung von ${ip}`);
			return fail(400, { username, message: 'Benutzername oder Passwort ist falsch.' });
		}

		clearFailures(ip);
		// Zwei-Faktor aktiv: erst nach dem Code eine Sitzung anlegen.
		if (user.totp_secret) {
			createChallenge(cookies, user.id);
			redirect(303, '/login/zwei-faktor');
		}
		createSession(cookies, user.id, request.headers.get('user-agent'));
		redirect(303, '/');
	}
};
