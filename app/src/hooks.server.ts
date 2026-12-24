// Muss als Erstes geladen werden, damit das Protokoll in den Einstellungen auch Startmeldungen enthält.
import '#lib/server/logbuffer.ts';
import { redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { building, version } from '$app/env';
import { stringify } from 'devalue';
import { purgeExpired, userCount, validateSession } from '#lib/server/auth.ts';
import { autoCheckoutDue, refreshAllActive } from '#lib/server/checkins.ts';
import { purgeTiles } from '#lib/server/tiles.ts';
import { dailyBackupIfDue } from '#lib/server/backup.ts';
import { notifyTick } from '#lib/server/notify.ts';
import { purgeNotifyLog } from '#lib/server/push.ts';
import { getSkin, getTheme } from '#lib/server/settings.ts';

// Seiten, die ohne Anmeldung erreichbar sind (inkl. Unterseiten wie /login/zwei-faktor).
const PUBLIC_PATHS = ['/login', '/setup', '/api/health'];
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

if (!building) {
	console.log(`[app] TrainTracking ${version} gestartet`);
	// Abgelaufene Sitzungen und Anmelde-Zwischenschritte beim Start und danach stündlich aufräumen.
	purgeExpired();
	setInterval(purgeExpired, 60 * 60 * 1000).unref();
	// Automatisches Auschecken 30 Minuten nach Ankunft: alle 5 Minuten prüfen.
	const runAuto = () => void autoCheckoutDue().catch((e) => console.error('[checkin]', e));
	runAuto();
	setInterval(runAuto, 5 * 60 * 1000).unref();
	// Tägliche Datensicherung (ab 3:30 Uhr, alle 15 Minuten geprüft; beim Start nachholen).
	const runBackup = () => void dailyBackupIfDue().catch((e) => console.error('[sicherung] fehlgeschlagen:', e));
	setTimeout(runBackup, 20_000).unref();
	setInterval(runBackup, 15 * 60 * 1000).unref();
	// Jede Minute: laufende Fahrten mit Echtzeit aktualisieren (auch bei geschlossener App),
	// danach Benachrichtigungen prüfen (nur für Benutzer mit eingerichtetem Gerät)
	const runNotify = () =>
		void refreshAllActive()
			.catch((e) => console.error('[checkin]', e))
			.then(() => notifyTick())
			.catch((e) => console.error('[benachrichtigung]', e));
	setTimeout(runNotify, 30 * 1000).unref();
	setInterval(runNotify, 60 * 1000).unref();
	setInterval(purgeNotifyLog, 24 * 60 * 60 * 1000).unref();
	// Alte Kartenkacheln täglich aufräumen.
	setInterval(() => void purgeTiles().catch((e) => console.error('[karte]', e)), 24 * 60 * 60 * 1000).unref();
}

/** Lehnt Anfragen ab, die nicht von unserer eigenen Seite kommen (Schutz gegen CSRF). */
function rejectForeignOrigin(request: Request, expected: string): Response | null {
	if (!UNSAFE_METHODS.has(request.method)) return null;
	const origin = request.headers.get('origin');
	if (origin === expected) return null;

	console.warn(`[csrf] Anfrage abgelehnt: Origin=${origin ?? '(fehlt)'}, erwartet=${expected}`);
	const message = `Anfrage abgelehnt. Bitte die App über ${expected} aufrufen.`;

	// Formular mit JavaScript: als Formularfehler zurückgeben, damit die Seite ihn anzeigt.
	if (request.headers.get('x-sveltekit-action') === 'true') {
		return new Response(JSON.stringify({ type: 'failure', status: 403, data: stringify({ message }) }), {
			status: 403,
			headers: { 'content-type': 'application/json' }
		});
	}
	return new Response(message, { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;

	const blocked = rejectForeignOrigin(event.request, event.url.origin);
	if (blocked) return blocked;

	const session = validateSession(event.cookies);
	event.locals.user = session?.user ?? null;
	event.locals.sessionId = session?.sessionId ?? null;

	const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + '/'));

	if (!isPublic) {
		// Noch kein Benutzer angelegt -> zur Ersteinrichtung.
		if (userCount() === 0) redirect(303, '/setup');
		if (!event.locals.user) {
			if (path.startsWith('/api/')) {
				return new Response(JSON.stringify({ error: 'Nicht angemeldet' }), {
					status: 401,
					headers: { 'content-type': 'application/json' }
				});
			}
			redirect(303, '/login');
		}
	}

	const theme = getTheme(event.cookies, event.locals.user?.id ?? null);
	const skin = getSkin(event.cookies, event.locals.user?.id ?? null);

	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%theme%', theme).replace('%skin%', skin)
	});

	// Zusätzliche Sicherheits-Header (die Content-Security-Policy setzt SvelteKit selbst).
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=()');
	if (!path.startsWith('/_app/')) response.headers.set('Cache-Control', 'no-store');

	return response;
};

/** Unerwartete Fehler: ins Log schreiben, dem Browser nur eine allgemeine Meldung zeigen. */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind === 'unknown') {
		console.error(`[fehler] ${event.request.method} ${event.url.pathname}:`, error);
		return { message: 'Interner Fehler. Details stehen im Container-Log.' };
	}
	if (kind === 'framework' && error.status === 404) return { message: 'Seite nicht gefunden.' };
};
