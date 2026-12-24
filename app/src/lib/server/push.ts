import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { ORIGIN } from '$app/env/private';
import { getDb } from './db.ts';

/*
  Web Push: Benachrichtigungen an installierte App bzw. Browser.
  Die Nachricht wird Ende-zu-Ende verschlüsselt an den Push-Dienst des Browsers geschickt (bei Chrome: Google),
  der sie nur weiterreicht. Der Server braucht dafür ausgehend Internet, eingehend nichts.
*/

export type PushPayload = { title: string; body?: string; url?: string; tag?: string; renotify?: boolean };
export type NotifyPrefs = { plan: boolean; gleis: boolean; ankunft: boolean; fristen: boolean };
export const DEFAULT_PREFS: NotifyPrefs = { plan: true, gleis: true, ankunft: true, fristen: true };

// Nur bekannte Push-Dienste anschreiben (verhindert, dass der Server beliebige Adressen aufruft)
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];
export function validEndpoint(raw: unknown): string | null {
	if (typeof raw !== 'string' || raw.length > 1000) return null;
	try {
		const u = new URL(raw);
		if (u.protocol === 'https:' && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) return u.href;
		// lokale Testumgebung
		if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return u.href;
	} catch {
		/* ungültig */
	}
	return null;
}

function kv(key: string): string | null {
	return (getDb().prepare('SELECT value FROM app_kv WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null;
}

let vapid: { publicKey: string; privateKey: string } | null = null;
/** VAPID-Schlüssel: beim ersten Bedarf erzeugt und in der Datenbank gespeichert (ist damit auch in den Sicherungen). */
export function vapidKeys() {
	if (vapid) return vapid;
	const stored = kv('vapid');
	if (stored) return (vapid = JSON.parse(stored));
	const k = generateVAPIDKeys();
	getDb().prepare("INSERT OR IGNORE INTO app_kv (key, value) VALUES ('vapid', ?)").run(JSON.stringify(k));
	return (vapid = JSON.parse(kv('vapid')!));
}
const subject = () => (ORIGIN?.startsWith('https://') ? ORIGIN : 'mailto:traintracking@localhost');

export function saveSubscription(userId: number, endpoint: string, p256dh: string, auth: string, label: string) {
	getDb()
		.prepare(
			`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label`
		)
		.run(userId, endpoint, p256dh, auth, label.slice(0, 80), Date.now());
}
export function deleteSubscription(userId: number, endpoint: string) {
	getDb().prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
}
export function listSubscriptions(userId: number) {
	return getDb().prepare('SELECT id, endpoint, label, created_at, last_ok FROM push_subscriptions WHERE user_id = ? ORDER BY created_at').all(userId) as {
		id: number;
		endpoint: string;
		label: string;
		created_at: number;
		last_ok: number | null;
	}[];
}
export const usersWithSubscriptions = () => (getDb().prepare('SELECT DISTINCT user_id FROM push_subscriptions').all() as { user_id: number }[]).map((r) => r.user_id);

export function getPrefs(userId: number): NotifyPrefs {
	const row = getDb().prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'notify'").get(userId) as { value: string } | undefined;
	try {
		return { ...DEFAULT_PREFS, ...(row ? JSON.parse(row.value) : {}) };
	} catch {
		return { ...DEFAULT_PREFS };
	}
}
export function setPrefs(userId: number, p: NotifyPrefs) {
	getDb()
		.prepare(`INSERT INTO settings (user_id, key, value) VALUES (?, 'notify', ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`)
		.run(userId, JSON.stringify(p));
}

/** Einmal-Schutz: true, wenn der Schlüssel neu ist (und merkt ihn sich). */
export function firstTime(userId: number, key: string): boolean {
	return getDb().prepare('INSERT OR IGNORE INTO notify_log (user_id, key, sent_at) VALUES (?, ?, ?)').run(userId, key, Date.now()).changes > 0;
}
export function purgeNotifyLog() {
	getDb().prepare('DELETE FROM notify_log WHERE sent_at < ?').run(Date.now() - 120 * 86400000);
}

/** Schickt eine Nachricht an alle Geräte des Benutzers. Abgelaufene Abos werden entfernt. Liefert die Zahl der zugestellten. */
export async function sendToUser(userId: number, payload: PushPayload, opts: { ttl?: number; urgent?: boolean } = {}): Promise<number> {
	const keys = vapidKeys();
	const db = getDb();
	const subs = db.prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?').all(userId) as { id: number; endpoint: string; p256dh: string; auth: string }[];
	let ok = 0;
	for (const s of subs) {
		if (!validEndpoint(s.endpoint)) continue;
		try {
			const req = generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
				TTL: opts.ttl ?? 3600,
				urgency: opts.urgent ? 'high' : 'normal',
				vapidDetails: { subject: subject(), publicKey: keys.publicKey, privateKey: keys.privateKey }
			});
			const res = await fetch(req.endpoint, { method: req.method, headers: req.headers as Record<string, string>, body: req.body as unknown as BodyInit, signal: AbortSignal.timeout(10_000) });
			if (res.status === 404 || res.status === 410) {
				db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id);
				continue;
			}
			if (!res.ok) {
				console.error(`[push] Zustellung abgelehnt: ${res.status}`);
				continue;
			}
			db.prepare('UPDATE push_subscriptions SET last_ok = ? WHERE id = ?').run(Date.now(), s.id);
			ok++;
		} catch (e) {
			console.error('[push] Zustellung fehlgeschlagen:', (e as Error).message);
		}
	}
	if (subs.length) console.log(`[push] ${payload.title}${ok < subs.length ? ` – an ${ok} von ${subs.length} Geräten zugestellt` : ''}`);
	return ok;
}
