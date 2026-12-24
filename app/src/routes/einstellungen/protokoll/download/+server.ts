import type { RequestHandler } from './$types';
import { getLogs } from '#lib/server/logbuffer.ts';

const fmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'medium' });
const LEVEL = { info: 'INFO ', warn: 'WARN ', error: 'FEHLER' } as const;

/** Protokoll als Textdatei, älteste Einträge zuerst */
export const GET: RequestHandler = () => {
	const text = getLogs()
		.reverse()
		.map((e) => `${fmt.format(new Date(e.t))}  ${LEVEL[e.level]}  [${e.source}] ${e.msg}`)
		.join('\n');
	const day = new Date().toISOString().slice(0, 10);
	return new Response(text + '\n', {
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'content-disposition': `attachment; filename="traintracking-protokoll-${day}.txt"`,
			'cache-control': 'no-store'
		}
	});
};
