import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { activeCheckin } from '#lib/server/checkins.ts';
import { departures, TransitousError } from '#lib/server/transitous.ts';

const MIN = 60_000;

/**
 * Anschlüsse am Ausstieg der laufenden Fahrt: Abfahrten von 10 Minuten vor bis 60 Minuten nach der Ankunft.
 * „umstieg“ = Minuten zwischen eigener Ankunft und Abfahrt (beides mit Echtzeit, falls vorhanden).
 */
export const GET: RequestHandler = async ({ locals }) => {
	const userId = locals.user!.id;
	const c = activeCheckin(userId);
	if (!c || !c.to_stop_id || c.to_lat == null || c.to_lon == null) return json({ arrival: null, list: [], error: null });
	const arrIso = c.arr_actual ?? c.arr_scheduled;
	const arr = arrIso ? Date.parse(arrIso) : Date.now();
	try {
		const r = await departures(c.to_station_id ?? c.to_stop_id, c.to_lat, c.to_lon, new Date(arr - 10 * MIN), new Date(arr + 60 * MIN));
		const arrMin = Math.floor(arr / MIN);
		const list = r.list
			.filter((d) => d.tripId !== c.trip_id)
			.map((d) => ({ ...d, umstieg: Math.floor(Date.parse(d.actual) / MIN) - arrMin }))
			.slice(0, 40);
		return json({ arrival: arrIso, stopName: c.to_name, list, error: null }, { headers: { 'cache-control': 'no-store' } });
	} catch (e) {
		if (!(e instanceof TransitousError)) throw e;
		return json({ arrival: arrIso, stopName: c.to_name, list: [], error: e.message });
	}
};
