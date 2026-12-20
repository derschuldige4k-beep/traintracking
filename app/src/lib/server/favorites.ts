import { getDb } from './db.ts';
import type { Stop } from './transitous.ts';

export type Favorite = { id: string; name: string; lat: number; lon: number; kind: 'zug' | 'bus' };
type Place = { id: string; name: string; lat: number; lon: number };

export function listFavorites(userId: number): Favorite[] {
	return getDb()
		.prepare('SELECT stop_id AS id, name, lat, lon, kind FROM favorites WHERE user_id = ? ORDER BY sort, created_at')
		.all(userId) as Favorite[];
}

/*
  Dieselbe Station kann je nach Herkunft verschiedene Kennungen haben (Suche: Station, Fahrt: Bahnsteig).
  Deshalb gilt als gleich: gleiche Kennung, oder gleicher Name (vereinfacht) und höchstens 400 m Abstand (Bahnsteige großer Bahnhöfe liegen weit auseinander).
*/
const norm = (n: string) =>
	n
		.toLowerCase()
		.replace(/hauptbahnhof/g, 'hbf')
		.replace(/[^a-z0-9äöüß]/g, '');

function metres(a: Place, b: Place) {
	const k = Math.cos((a.lat * Math.PI) / 180);
	return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * k);
}

export const sameStation = (a: Place, b: Place) => a.id === b.id || (norm(a.name) === norm(b.name) && metres(a, b) < 400);

/** Markiert Favoriten und übernimmt dabei die Kennung des gespeicherten Favoriten, damit der Stern überall denselben Eintrag schaltet. */
export function markFavorites<T extends Place>(userId: number, list: T[]): (T & { favorite: boolean })[] {
	const favs = listFavorites(userId);
	return list.map((s) => {
		const f = favs.find((f) => sameStation(f, s));
		return f ? { ...s, id: f.id, favorite: true } : { ...s, favorite: false };
	});
}

export function addFavorite(userId: number, stop: Pick<Stop, 'id' | 'name' | 'lat' | 'lon' | 'kind'>) {
	// Schon als Favorit vorhanden (evtl. mit anderer Kennung)? Dann nichts tun.
	if (listFavorites(userId).some((f) => sameStation(f, stop))) return;
	getDb()
		.prepare(
			`INSERT INTO favorites (user_id, stop_id, name, lat, lon, kind, sort, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM favorites WHERE user_id = ?), ?)
			 ON CONFLICT(user_id, provider, stop_id) DO NOTHING`
		)
		.run(userId, stop.id, stop.name, stop.lat, stop.lon, stop.kind, userId, Date.now());
}

export function removeFavorite(userId: number, stopId: string) {
	getDb().prepare('DELETE FROM favorites WHERE user_id = ? AND stop_id = ?').run(userId, stopId);
}
