import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { markFavorites } from '#lib/server/favorites.ts';
import { nearbyStops, TransitousError } from '#lib/server/transitous.ts';
import { coords } from '#lib/server/validate.ts';

export const GET: RequestHandler = async ({ url, locals }) => {
	const pos = coords(url.searchParams.get('lat'), url.searchParams.get('lon'));
	if (!pos) return json({ message: 'Ungültiger Standort.' }, { status: 400 });
	try {
		const stops = await nearbyStops(pos.lat, pos.lon);
		return json(markFavorites(locals.user!.id, stops));
	} catch (e) {
		if (e instanceof TransitousError) return json({ message: e.message }, { status: 502 });
		throw e;
	}
};
