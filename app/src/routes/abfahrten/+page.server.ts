import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { favoriteIds } from '#lib/server/favorites.ts';
import { departures, TransitousError } from '#lib/server/transitous.ts';
import { coords, stopId } from '#lib/server/validate.ts';

export const load: PageServerLoad = async ({ url, locals }) => {
	const id = stopId(url.searchParams.get('stop'));
	const pos = coords(url.searchParams.get('lat'), url.searchParams.get('lon'));
	if (!id || !pos) error(400, 'Haltestelle fehlt oder ist ungültig.');

	const name = (url.searchParams.get('name') ?? '').slice(0, 120);
	const kind = url.searchParams.get('kind') === 'bus' ? ('bus' as const) : ('zug' as const);
	const stop = { id, name, lat: pos.lat, lon: pos.lon, kind };

	try {
		const result = await departures(id, pos.lat, pos.lon, 60);
		return {
			stop: { ...stop, name: name || result.stopName, favorite: favoriteIds(locals.user!.id).has(id) },
			departures: result.list,
			fetchedAt: new Date().toISOString(),
			error: null as string | null
		};
	} catch (e) {
		if (!(e instanceof TransitousError)) throw e;
		return { stop: { ...stop, favorite: favoriteIds(locals.user!.id).has(id) }, departures: [], fetchedAt: new Date().toISOString(), error: e.message };
	}
};
