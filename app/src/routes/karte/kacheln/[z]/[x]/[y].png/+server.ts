import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getTile, validTile } from '#lib/server/tiles.ts';

// Nur für angemeldete Nutzer (siehe hooks.server.ts) – der Server ist kein offener Kachel-Proxy.
export const GET: RequestHandler = async ({ params }) => {
	const z = Number(params.z);
	const x = Number(params.x);
	const y = Number(params.y);
	if (!validTile(z, x, y)) error(400, 'Ungültige Kachel');
	try {
		const data = await getTile(z, x, y);
		return new Response(new Uint8Array(data), {
			headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400' }
		});
	} catch {
		error(502, 'Kachel nicht verfügbar');
	}
};
