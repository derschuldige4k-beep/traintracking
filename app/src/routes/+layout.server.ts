import type { LayoutServerLoad } from './$types';
import { getMapStyle, getSkin, getTheme } from '#lib/server/settings.ts';

export const load: LayoutServerLoad = ({ locals, cookies }) => {
	const id = locals.user?.id ?? null;
	return {
		user: locals.user,
		mapStyle: locals.user ? getMapStyle(locals.user.id) : ('auto' as const),
		// Design auch nach Seitenwechsel ohne Neuladen (z. B. direkt nach dem Login) übernehmen
		theme: getTheme(cookies, id),
		skin: getSkin(cookies, id)
	};
};
