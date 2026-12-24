import type { PageServerLoad } from './$types';
import { getLogs, startedAt } from '#lib/server/logbuffer.ts';

export const load: PageServerLoad = () => {
	const all = getLogs();
	return {
		entries: all.slice(0, 1000),
		total: all.length,
		startedAt,
		counts: { warn: all.filter((e) => e.level === 'warn').length, error: all.filter((e) => e.level === 'error').length }
	};
};
