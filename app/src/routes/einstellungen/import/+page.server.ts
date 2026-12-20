import type { Actions, PageServerLoad } from './$types';
import { importedCount, removeImported } from '#lib/server/importer.ts';

export const load: PageServerLoad = ({ locals }) => ({ imported: importedCount(locals.user!.id, 'travelynx') });

export const actions: Actions = {
	entfernen: ({ locals }) => ({ removed: removeImported(locals.user!.id, 'travelynx') })
};
