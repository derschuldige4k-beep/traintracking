import type { PageServerLoad } from './$types';
import { listFavorites } from '#lib/server/favorites.ts';

/** Aktuelle Stunde (0–23) in deutscher Zeit. */
function berlinHour(now = new Date()): number {
	const parts = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' }).formatToParts(now);
	return Number(parts.find((p) => p.type === 'hour')?.value ?? 12);
}

export const load: PageServerLoad = ({ locals }) => {
	const h = berlinHour();
	const greeting = h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
	return { greeting, favorites: listFavorites(locals.user!.id) };
};
