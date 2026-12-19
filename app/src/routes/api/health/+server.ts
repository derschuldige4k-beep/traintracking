import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';

// Für den Docker-Healthcheck. Gibt keine Daten preis.
export function GET() {
	try {
		getDb().prepare('SELECT 1').get();
		return json({ ok: true });
	} catch {
		return json({ ok: false }, { status: 503 });
	}
}
