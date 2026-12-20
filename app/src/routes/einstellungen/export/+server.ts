import type { RequestHandler } from './$types';
import { exportCsv, exportJson } from '#lib/server/exporter.ts';

// Download des eigenen Exports (nur angemeldet, siehe hooks.server.ts).
export const GET: RequestHandler = ({ url, locals }) => {
	const userId = locals.user!.id;
	const day = new Date().toISOString().slice(0, 10);
	if (url.searchParams.get('format') === 'csv') {
		return new Response(exportCsv(userId), {
			headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="traintracking-fahrten-${day}.csv"`, 'cache-control': 'no-store' }
		});
	}
	return new Response(JSON.stringify(exportJson(userId), null, 1), {
		headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="traintracking-export-${day}.json"`, 'cache-control': 'no-store' }
	});
};
