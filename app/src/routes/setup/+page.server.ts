import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	clearFailures,
	createSession,
	createUser,
	isRateLimited,
	passwordProblem,
	recordFailure,
	setupTokenConfigured,
	setupTokenValid,
	userCount
} from '#lib/server/auth.ts';

export const load: PageServerLoad = () => {
	// Die Ersteinrichtung geht nur, solange es noch keinen Benutzer gibt.
	if (userCount() > 0) redirect(303, '/login');
	return { tokenConfigured: setupTokenConfigured() };
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		if (userCount() > 0) redirect(303, '/login');

		const ip = getClientAddress();
		if (isRateLimited(ip)) {
			return fail(429, { username: '', message: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' });
		}

		const form = await request.formData();
		const token = String(form.get('token') ?? '');
		const username = String(form.get('username') ?? '').trim();
		const password = String(form.get('password') ?? '');
		const password2 = String(form.get('password2') ?? '');

		if (!setupTokenConfigured()) {
			return fail(500, { username, message: 'SETUP_TOKEN fehlt in der .env (mind. 16 Zeichen).' });
		}
		if (!setupTokenValid(token)) {
			recordFailure(ip);
			return fail(403, { username, message: 'Der Einrichtungs-Code ist falsch.' });
		}
		if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
			return fail(400, { username, message: 'Benutzername: 3–32 Zeichen, nur Buchstaben, Ziffern, . _ -' });
		}
		const problem = passwordProblem(password);
		if (problem) return fail(400, { username, message: problem });
		if (password !== password2) {
			return fail(400, { username, message: 'Die Passwörter stimmen nicht überein.' });
		}

		const userId = await createUser(username, password);
		clearFailures(ip);
		createSession(cookies, userId, request.headers.get('user-agent'));
		redirect(303, '/');
	}
};
