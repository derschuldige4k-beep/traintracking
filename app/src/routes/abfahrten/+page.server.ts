import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { markFavorites } from '#lib/server/favorites.ts';
import { departures, TransitousError } from '#lib/server/transitous.ts';
import { coords, isoTime, stopId } from '#lib/server/validate.ts';

const MIN = 60_000;
const MAX_SPAN = 6 * 60 * MIN; // höchstens 6 Stunden auf einmal, schont die Fahrplanauskunft

export const load: PageServerLoad = async ({ url, locals }) => {
	const id = stopId(url.searchParams.get('stop'));
	const pos = coords(url.searchParams.get('lat'), url.searchParams.get('lon'));
	if (!id || !pos) error(400, 'Haltestelle fehlt oder ist ungültig.');

	const name = (url.searchParams.get('name') ?? '').slice(0, 120);
	const kind = url.searchParams.get('kind') === 'bus' ? ('bus' as const) : ('zug' as const);
	const stop = { id, name, lat: pos.lat, lon: pos.lon, kind };

	// Zeitraum: Standard 30 Minuten zurück bis 30 Minuten voraus; „Früher“/„Später“ erweitern ihn.
	// „um“ = gewählter Zeitpunkt (Zeitauswahl); ohne Angabe gilt jetzt.
	const now = Date.now();
	const at = Date.parse(isoTime(url.searchParams.get('um')) ?? '') || null;
	const ref = at ?? now;
	let from = Date.parse(isoTime(url.searchParams.get('von')) ?? '') || ref - 30 * MIN;
	let to = Date.parse(isoTime(url.searchParams.get('bis')) ?? '') || ref + 30 * MIN;
	if (to <= from) to = from + 60 * MIN;
	if (to - from > MAX_SPAN) from = to - MAX_SPAN;

	const range = { from: new Date(from).toISOString(), to: new Date(to).toISOString(), custom: url.searchParams.has('von') || url.searchParams.has('bis'), at: at ? new Date(at).toISOString() : null };
	const fm = markFavorites(locals.user!.id, [{ id, name, lat: pos.lat, lon: pos.lon }])[0];
	const favorite = fm.favorite;
	const favId = fm.id; // Kennung des gespeicherten Favoriten (kann von der URL abweichen)
	try {
		const result = await departures(id, pos.lat, pos.lon, new Date(from), new Date(to));
		return {
			stop: { ...stop, name: name || result.stopName, favorite, favId },
			departures: result.list,
			range,
			fetchedAt: new Date().toISOString(),
			error: null as string | null
		};
	} catch (e) {
		if (!(e instanceof TransitousError)) throw e;
		return { stop: { ...stop, favorite, favId }, departures: [], range, fetchedAt: new Date().toISOString(), error: e.message };
	}
};
