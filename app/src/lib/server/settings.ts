import type { Cookies } from '@sveltejs/kit';
import { getDb } from './db';

export const THEMES = ['hell', 'dunkel', 'system'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = 'tt_theme';

export function isTheme(v: unknown): v is Theme {
	return typeof v === 'string' && (THEMES as readonly string[]).includes(v);
}

/** Design-Wahl: in der DB (gilt auf allen Geräten) und als Cookie (für die Seite vor dem Login). */
export function getTheme(cookies: Cookies, userId: number | null): Theme {
	if (userId) {
		const row = getDb()
			.prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'theme'")
			.get(userId) as { value: string } | undefined;
		if (row && isTheme(row.value)) return row.value;
	}
	const c = cookies.get(THEME_COOKIE);
	return isTheme(c) ? c : 'system';
}

export function setTheme(cookies: Cookies, userId: number, theme: Theme) {
	getDb()
		.prepare(
			`INSERT INTO settings (user_id, key, value) VALUES (?, 'theme', ?)
			 ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
		)
		.run(userId, theme);
	cookies.set(THEME_COOKIE, theme, {
		path: '/',
		httpOnly: false,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
}

// Design (Formen, Schrift, Hintergrund) – unabhängig von Hell/Dunkel. Ebenfalls DB + Cookie.
export const SKINS = ['w11', 'metro', 'aero'] as const;
export type Skin = (typeof SKINS)[number];
export const SKIN_COOKIE = 'tt_skin';
export const isSkin = (v: unknown): v is Skin => typeof v === 'string' && (SKINS as readonly string[]).includes(v);

export function getSkin(cookies: Cookies, userId: number | null): Skin {
	if (userId) {
		const row = getDb().prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'skin'").get(userId) as { value: string } | undefined;
		if (row && isSkin(row.value)) return row.value;
	}
	const c = cookies.get(SKIN_COOKIE);
	return isSkin(c) ? c : 'w11';
}

export function setSkin(cookies: Cookies, userId: number, skin: Skin) {
	getDb()
		.prepare(
			`INSERT INTO settings (user_id, key, value) VALUES (?, 'skin', ?)
			 ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
		)
		.run(userId, skin);
	cookies.set(SKIN_COOKIE, skin, { path: '/', httpOnly: false, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
}

// Kartendarstellung: graue Karte passend zum Design (auto), immer hell/dunkel oder farbige OSM-Karte.
export const MAP_STYLES = ['auto', 'hell', 'dunkel', 'farbig'] as const;
export type MapStyle = (typeof MAP_STYLES)[number];
export const isMapStyle = (v: unknown): v is MapStyle => typeof v === 'string' && (MAP_STYLES as readonly string[]).includes(v);

export function getMapStyle(userId: number): MapStyle {
	const row = getDb().prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'map_style'").get(userId) as { value: string } | undefined;
	return row && isMapStyle(row.value) ? row.value : 'auto';
}

export function setMapStyle(userId: number, style: MapStyle) {
	getDb()
		.prepare(
			`INSERT INTO settings (user_id, key, value) VALUES (?, 'map_style', ?)
			 ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`
		)
		.run(userId, style);
}
