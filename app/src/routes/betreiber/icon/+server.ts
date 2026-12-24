import type { RequestHandler } from './$types';
import { domainFor, iconFor } from '#lib/server/operators.ts';

/** Icon des Betreibers, z. B. /betreiber/icon?name=DB%20Regio%20NRW – 404, wenn keins bekannt ist. */
export const GET: RequestHandler = async ({ url }) => {
	const name = (url.searchParams.get('name') ?? '').slice(0, 200);
	const domain = domainFor(name);
	const icon = domain ? await iconFor(domain) : null;
	if (!icon) return new Response(null, { status: 404, headers: { 'cache-control': 'private, max-age=86400' } });
	return new Response(new Uint8Array(icon.data), {
		headers: {
			'content-type': icon.type,
			'cache-control': 'private, max-age=604800',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'"
		}
	});
};
