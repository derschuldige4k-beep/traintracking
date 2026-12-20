/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/*
  Service Worker: nur für die Installation als App und für Benachrichtigungen.
  Bewusst kein Offline-Zwischenspeicher – Fahrplandaten sollen nie veraltet angezeigt werden.
*/
const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => void sw.skipWaiting());
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()));

type Payload = { title: string; body?: string; url?: string; tag?: string; renotify?: boolean };

sw.addEventListener('push', (e) => {
	let p: Payload = { title: 'TrainTracking' };
	try {
		p = { ...p, ...(e.data?.json() as Payload) };
	} catch {
		p.body = e.data?.text();
	}
	// Nur eigene Pfade öffnen
	const url = typeof p.url === 'string' && p.url.startsWith('/') && !p.url.startsWith('//') ? p.url : '/';
	e.waitUntil(
		sw.registration.showNotification(p.title, {
			body: p.body,
			tag: p.tag,
			renotify: !!p.tag && p.renotify !== false,
			icon: '/icon-192.png',
			badge: '/badge-96.png',
			lang: 'de',
			data: { url }
		} as NotificationOptions)
	);
});

sw.addEventListener('notificationclick', (e) => {
	e.notification.close();
	const url = new URL((e.notification.data?.url as string) ?? '/', sw.location.origin).href;
	e.waitUntil(
		(async () => {
			const all = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const own = all.find((c) => new URL(c.url).origin === sw.location.origin);
			if (own) {
				await own.focus();
				if ('navigate' in own) await (own as WindowClient).navigate(url).catch(() => undefined);
				return;
			}
			await sw.clients.openWindow(url);
		})()
	);
});
