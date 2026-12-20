import type { PageServerLoad } from './$types';
import { listFavorites, markFavorites } from '#lib/server/favorites.ts';
import { activeCheckin, autoCheckoutDue, lastFinished } from '#lib/server/checkins.ts';
import { recentStations } from '#lib/server/suggestions.ts';
import { plansSoon } from '#lib/server/plans.ts';
import { openClaims } from '#lib/server/claims.ts';
import { wrappedSeasonYear } from '#lib/server/wrapped.ts';
import { listTrips } from '#lib/server/trips.ts';
import { badgesOfTrip } from '#lib/server/collect.ts';

/** Aktuelle Stunde (0–23) in deutscher Zeit. */
function berlinHour(now = new Date()): number {
	const parts = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' }).formatToParts(now);
	return Number(parts.find((p) => p.type === 'hour')?.value ?? 12);
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const userId = locals.user!.id;
	const h = berlinHour();
	const greeting = h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
	await autoCheckoutDue(userId);
	const a = activeCheckin(userId);
	const active = a
		? { line: a.line, category: a.category, direction: a.direction, to: a.to_name, arrScheduled: a.arr_scheduled, arrActual: a.arr_actual, depScheduled: a.dep_scheduled, depActual: a.dep_actual, from: a.from_name }
		: null;
	// Rückmeldung nach Auschecken/Rückgängig bzw. automatischem Auschecken (letzte 2 Stunden).
	const flash = url.searchParams.get('fahrt');
	const last = lastFinished(userId);
	const recent = last && last.checked_out_at && Date.now() - last.checked_out_at < 2 * 60 * 60 * 1000 ? last : null;
	return {
		greeting,
		favorites: listFavorites(userId),
		plans: a ? [] : plansSoon(userId),
		claims: openClaims(userId),
		wrapped: (() => {
			const y = wrappedSeasonYear();
			return y && listTrips(userId, y).length >= 10 ? y : null;
		})(),
		recent: markFavorites(userId, recentStations(userId)),
		active,
		flash: flash === 'gespeichert' || flash === 'verworfen' ? flash : null,
		// mit der letzten Fahrt neu erreichte Abzeichen (bis 2 Stunden nach dem Auschecken)
		newBadges: recent && !active ? badgesOfTrip(userId, recent.id).map((b) => ({ id: b.id, icon: b.icon, title: b.title })) : [],
		last: recent && !active ? { line: recent.line, to: recent.to_name, auto: !!recent.auto_checkout } : null
	};
};
