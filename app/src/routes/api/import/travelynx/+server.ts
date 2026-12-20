import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { importTrips } from '#lib/server/importer.ts';

// Nimmt umgerechnete Fahrten in kleinen Paketen entgegen (Standard-Größenlimit des Servers bleibt bestehen).
export const POST: RequestHandler = async ({ request, locals }) => {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ message: 'Ungültige Daten.' }, { status: 400 });
	}
	const trips = (body as { trips?: unknown })?.trips;
	if (!Array.isArray(trips) || trips.length === 0 || trips.length > 100) return json({ message: 'Ungültiges Paket.' }, { status: 400 });
	return json(importTrips(locals.user!.id, 'travelynx', trips));
};
