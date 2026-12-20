import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { importOwnTrips } from '#lib/server/importer.ts';
import { addFavorite } from '#lib/server/favorites.ts';
import { addPlans } from '#lib/server/plans.ts';
import { coords, stopId } from '#lib/server/validate.ts';

// Import aus dem eigenen Export, paketweise: { trips?: [...], favorites?: [...], planned?: [...] }
export const POST: RequestHandler = async ({ request, locals }) => {
	const body = (await request.json().catch(() => null)) as { trips?: unknown; favorites?: unknown; planned?: unknown } | null;
	if (!body) return json({ message: 'Ungültige Daten.' }, { status: 400 });
	const userId = locals.user!.id;
	const arr = (v: unknown, max: number) => (Array.isArray(v) ? (v.length <= max ? v : null) : []);
	const trips = arr(body.trips, 100);
	const favs = arr(body.favorites, 200);
	const planned = arr(body.planned, 50);
	if (!trips || !favs || !planned) return json({ message: 'Paket zu groß.' }, { status: 400 });

	const result = trips.length ? importOwnTrips(userId, trips) : { imported: 0, duplicates: 0, invalid: 0 };
	let favorites = 0;
	for (const f of favs as Record<string, unknown>[]) {
		const id = stopId(f?.id);
		const pos = coords(f?.lat, f?.lon);
		const name = typeof f?.name === 'string' ? f.name.trim().slice(0, 120) : '';
		if (id && pos && name) {
			addFavorite(userId, { id, name, lat: pos.lat, lon: pos.lon, kind: f.kind === 'bus' ? 'bus' : 'zug' });
			favorites++;
		}
	}
	const plans = planned.length ? addPlans(userId, planned) : { added: 0 };
	return json({ ...result, favorites, plans: plans.added });
};
