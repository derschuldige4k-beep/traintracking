import type { Actions, PageServerLoad } from './$types';
import { importedCount, removeImported } from '#lib/server/importer.ts';
import { createBackup } from '#lib/server/backup.ts';

export const load: PageServerLoad = ({ locals }) => ({ imported: importedCount(locals.user!.id, 'travelynx') });

export const actions: Actions = {
	entfernen: async ({ locals }) => {
		await createBackup('vor-import'); // vorher sichern
		return { removed: removeImported(locals.user!.id, 'travelynx') };
	}
};
