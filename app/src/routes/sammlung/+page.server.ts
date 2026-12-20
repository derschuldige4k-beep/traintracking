import type { PageServerLoad } from './$types';
import { computeCollection } from '#lib/server/collect.ts';

export const load: PageServerLoad = ({ locals }) => {
	const c = computeCollection(locals.user!.id);
	return {
		...c,
		// Koordinaten auf ca. 10 m runden, das reicht für die Karte und hält die Seite klein
		stations: c.stations.map((s) => ({ ...s, lat: Math.round(s.lat * 1e4) / 1e4, lon: Math.round(s.lon * 1e4) / 1e4 }))
	};
};
