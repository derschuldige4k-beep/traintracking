import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { sendToUser } from '#lib/server/push.ts';

export const POST: RequestHandler = async ({ locals }) => {
	const sent = await sendToUser(locals.user!.id, { title: 'TrainTracking', body: 'Testnachricht: Benachrichtigungen funktionieren.', url: '/einstellungen#benachrichtigungen', tag: 'test' }, { ttl: 300, urgent: true });
	return json({ sent });
};
