import { getDb } from './db.ts';
import type { Stop } from './transitous.ts';

export type Favorite = { id: string; name: string; lat: number; lon: number; kind: 'zug' | 'bus' };

export function listFavorites(userId: number): Favorite[] {
	return getDb()
		.prepare('SELECT stop_id AS id, name, lat, lon, kind FROM favorites WHERE user_id = ? ORDER BY sort, created_at')
		.all(userId) as Favorite[];
}

export function favoriteIds(userId: number): Set<string> {
	return new Set(listFavorites(userId).map((f) => f.id));
}

export function addFavorite(userId: number, stop: Pick<Stop, 'id' | 'name' | 'lat' | 'lon' | 'kind'>) {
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
