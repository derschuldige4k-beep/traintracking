import type { PageServerLoad } from './$types';
import { backfillGeometry } from '#lib/server/checkins.ts';
import { berlinYear, listTrips, tripYears } from '#lib/server/trips.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const userId = locals.user!.id;
	// Streckenverlauf für ein paar ältere Fahrten nachladen (höchstens wenige Sekunden).
	await Promise.race([backfillGeometry(userId, 8).catch(() => 0), new Promise((r) => setTimeout(r, 4000))]);

	const years = tripYears(userId);
	const asked = Number(url.searchParams.get('jahr'));
	const all = url.searchParams.get('jahr') === 'alle';
	const year = all ? null : years.includes(asked) ? asked : (years[0] ?? berlinYear(new Date().toISOString()));
	const trips = listTrips(userId, year);

	const drawable = trips
		.map((t) => ({
			id: t.id,
			line: t.line,
			category: t.category,
			from: t.from_name,
			to: t.to_name ?? '',
			dep: t.dep_scheduled,
			km: (t.distance_m ?? 0) / 1000,
			geometry: t.geometry || null,
			// Ohne Streckenverlauf: gestrichelte Luftlinie, falls Koordinaten bekannt sind
			straight:
				!t.geometry && t.from_lat != null && t.from_lon != null && t.to_lat != null && t.to_lon != null
					? ([[t.from_lat, t.from_lon], [t.to_lat, t.to_lon]] as [number, number][])
					: null
		}))
		.filter((t) => t.geometry || t.straight);

	return { years, year, trips: drawable, missing: trips.length - drawable.length, total: trips.length };
};
