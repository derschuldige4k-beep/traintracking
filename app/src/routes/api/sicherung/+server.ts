import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { createBackup } from '#lib/server/backup.ts';

// Sicherung vor einer riskanten Aktion (z. B. Import), vom Browser aus angestoßen.
export const POST: RequestHandler = async () => {
	try {
		const b = await createBackup('vor-import');
		return json({ ok: true, name: b.name });
	} catch (e) {
		console.error('[sicherung] fehlgeschlagen:', e);
		return json({ message: 'Sicherung fehlgeschlagen.' }, { status: 500 });
	}
};
