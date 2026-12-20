import type { LayoutServerLoad } from './$types';
import { getMapStyle } from '#lib/server/settings.ts';

export const load: LayoutServerLoad = ({ locals }) => {
	return { user: locals.user, mapStyle: locals.user ? getMapStyle(locals.user.id) : ('auto' as const) };
};
