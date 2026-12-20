// Gemeinsame Hilfen für Haltestellen im Browser.
export type StopItem = {
	id: string;
	name: string;
	lat: number;
	lon: number;
	kind: 'zug' | 'bus';
	lines?: string;
	distance?: number;
	favorite?: boolean;
};

export function departuresUrl(s: Pick<StopItem, 'id' | 'name' | 'lat' | 'lon' | 'kind'>): string {
	const p = new URLSearchParams({ stop: s.id, name: s.name, lat: String(s.lat), lon: String(s.lon), kind: s.kind });
	return `/abfahrten?${p}`;
}

export function formatDistance(m?: number): string {
	if (m === undefined) return '';
	return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Favorit setzen oder entfernen. Gibt den neuen Zustand zurück, bei Fehler den alten. */
export async function toggleFavorite(s: StopItem): Promise<boolean> {
	const was = !!s.favorite;
	const res = was
		? await fetch(`/api/favoriten?id=${encodeURIComponent(s.id)}`, { method: 'DELETE' })
		: await fetch('/api/favoriten', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, kind: s.kind })
			});
	return res.ok ? !was : was;
}

/** Link zur Fahrt-Seite (Einchecken) für eine Abfahrt. */
export const tripUrl = (d: { tripId: string; stopId: string; scheduled: string }, ziel?: { lat: number; lon: number }) =>
	`/fahrt?${new URLSearchParams({ trip: d.tripId, stop: d.stopId, time: d.scheduled, ...(ziel ? { zlat: String(ziel.lat), zlon: String(ziel.lon) } : {}) })}`;
