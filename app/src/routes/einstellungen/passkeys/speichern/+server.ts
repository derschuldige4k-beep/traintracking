import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { finishRegistration } from '#lib/server/passkeys.ts';

// Schritt 2: Antwort des Geräts prüfen und den Passkey speichern.
export const POST: RequestHandler = async ({ request, cookies, locals }) => {
	const body = (await request.json().catch(() => null)) as { response?: unknown; name?: string } | null;
	if (!body?.response) return json({ message: 'Ungültige Anfrage.' }, { status: 400 });

	const name = String(body.name ?? '').trim().slice(0, 40) || 'Passkey';
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const result = await finishRegistration(cookies, locals.user!.id, body.response as any, name);
	return result.ok ? json({ ok: true }) : json({ message: result.message }, { status: 400 });
};
