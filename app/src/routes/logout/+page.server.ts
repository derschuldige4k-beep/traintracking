import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { deleteSession } from '#lib/server/auth.ts';

// Abmelden nur per POST (Formular), damit ein Link oder Bild niemanden abmelden kann.
export const load: PageServerLoad = () => redirect(303, '/');

export const actions: Actions = {
	default: ({ cookies, locals }) => {
		deleteSession(cookies, locals.sessionId);
		redirect(303, '/login');
	}
};
