import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addFavorite, removeFavorite } from '#lib/server/favorites.ts';
import { coords, stopId } from '#lib/server/validate.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const id = stopId(body?.id);
	const pos = coords(body?.lat, body?.lon);
	const name = String(body?.name ?? '').trim().slice(0, 120);
	if (!id || !pos || !name) return json({ message: 'Ungültige Haltestelle.' }, { status: 400 });
	addFavorite(locals.user!.id, { id, name, lat: pos.lat, lon: pos.lon, kind: body?.kind === 'bus' ? 'bus' : 'zug' });
	return json({ ok: true });
};

export const DELETE: RequestHandler = async ({ url, locals }) => {
	const id = stopId(url.searchParams.get('id'));
	if (!id) return json({ message: 'Ungültige Haltestelle.' }, { status: 400 });
	removeFavorite(locals.user!.id, id);
	return json({ ok: true });
};
