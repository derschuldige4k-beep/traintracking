import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	clearChallenge,
	clearFailures,
	createSession,
	failChallenge,
	getChallenge,
	isRateLimited,
	recordFailure
} from '#lib/server/auth.ts';
import { checkSecondFactor } from '#lib/server/twofactor.ts';

export const load: PageServerLoad = ({ cookies, locals }) => {
	if (locals.user) redirect(303, '/');
	if (!getChallenge(cookies)) redirect(303, '/login');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const ip = getClientAddress();
		if (isRateLimited(ip)) {
			return fail(429, { message: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' });
		}

		const challenge = getChallenge(cookies);
		if (!challenge) redirect(303, '/login');

		const form = await request.formData();
		const code = String(form.get('code') ?? '');
		const result = checkSecondFactor(challenge.user_id, code);

		if (!result.ok) {
			failChallenge(challenge.id);
			recordFailure(ip);
			console.warn(`[auth] Falscher Zwei-Faktor-Code von ${ip}`);
			return fail(400, { message: 'Der Code ist falsch oder abgelaufen.' });
		}

		clearChallenge(cookies, challenge.id);
		clearFailures(ip);
		createSession(cookies, challenge.user_id, request.headers.get('user-agent'));
		redirect(303, result.usedRecovery ? '/einstellungen?wiederherstellung=1' : '/');
	}
};
