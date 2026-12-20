import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { activeCheckin } from '#lib/server/checkins.ts';
import { findPatterns, resolveSuggestions } from '#lib/server/suggestions.ts';
import { coords } from '#lib/server/validate.ts';

// Wird von der Startseite nachgeladen, damit sie nicht auf die Fahrplanauskunft warten muss.
export const GET: RequestHandler = async ({ url, locals }) => {
	const userId = locals.user!.id;
	if (activeCheckin(userId)) return json([]);
	const pos = url.searchParams.has('lat') ? coords(url.searchParams.get('lat'), url.searchParams.get('lon')) : null;
	const patterns = findPatterns(userId, Date.now(), pos ?? undefined);
	return json(await resolveSuggestions(patterns));
};
