import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { favoriteIds } from '#lib/server/favorites.ts';
import { searchStops, TransitousError } from '#lib/server/transitous.ts';
import { coords } from '#lib/server/validate.ts';

export const GET: RequestHandler = async ({ url, locals }) => {
	const q = url.searchParams.get('q') ?? '';
	const near = coords(url.searchParams.get('lat'), url.searchParams.get('lon')) ?? undefined;
	try {
		const favs = favoriteIds(locals.user!.id);
		const stops = await searchStops(q, near);
		return json(stops.map((s) => ({ ...s, favorite: favs.has(s.id) })));
	} catch (e) {
		if (e instanceof TransitousError) return json({ message: e.message }, { status: 502 });
		throw e;
	}
};
