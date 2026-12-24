import { lookup } from 'node:dns/promises';
import { mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { dirname, join } from 'node:path';
import { DATABASE_PATH } from '$app/env/private';
import { getDb } from './db.ts';

/*
  Betreiber-Icons: das Website-Icon (Favicon) des Verkehrsunternehmens, klein neben der Fahrt.
  - Welche Website zu welchem Betreiber gehört, liefert Transitous bei Abfahrten und Fahrten mit (agencyUrl).
    Die App merkt sich das je Betreibername, so bekommen auch ältere Fahrten (z. B. aus travelynx) ein Icon.
  - Der Server holt das Icon einmal ab und speichert es in data/icons (30 Tage; „kein Icon“ 7 Tage).
  - Sicherheit: nur https, nur öffentliche Adressen (keine Geräte im Heimnetz), Weiterleitungen werden einzeln geprüft,
    nur echte Rasterbilder (PNG, ICO, GIF, JPEG, WebP), höchstens 300 KB. Kein SVG (könnte Skripte enthalten).
  - Kommt der Server nicht direkt an das Icon (manche Seiten, z. B. bahn.de, sperren Server), fragt er den Icon-Dienst
    von DuckDuckGo. Dorthin geht nur die Domain des Betreibers.
  - Für verbreitete Betreiber ist die Website fest hinterlegt; in den Einstellungen lässt sie sich je Betreiber selbst festlegen.
  - Im Repository liegen keine Logos.
*/

const UA = 'TrainTracking/1.3 (+https://github.com/derschuldige4k-beep/traintracking)';
const DIR = join(dirname(DATABASE_PATH), 'icons');
const OK_TTL = 30 * 86400_000;
const NONE_TTL = 7 * 86400_000;
const MAX_BYTES = 300 * 1024;
const CACHE_V = 2; // ältere „kein Icon“-Einträge (vor dem DuckDuckGo-Ersatz) gelten als abgelaufen

// Fest hinterlegte Websites (Name des Betreibers → Domain); geprüft im Dezember 2026
const KNOWN: [RegExp, string][] = [
	[/^(DB(\s|$)|Deutsche Bahn)/i, 'bahn.de'],
	[/^Arverio Baden-W/i, 'arverio-bw.de'],
	[/^Arverio/i, 'arverio.de'],
	[/^Albtal-Verkehrs-Gesellschaft|^AVG(\s|$)/i, 'avg.info'],
	[/^SWEG/i, 'sweg.de'],
	[/^National Express/i, 'nationalexpress.de']
];

/** Domain aus einer Website-Adresse, ohne „www.“; null, wenn unbrauchbar. */
export function domainOf(url: string | null | undefined): string | null {
	if (!url) return null;
	try {
		const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
		const h = u.hostname.toLowerCase().replace(/^www\./, '');
		if (isIP(h) || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || /\.(local|lan|internal|home\.arpa|ts\.net)$/.test(h)) return null;
		return h;
	} catch {
		return null;
	}
}

const learned = new Map<string, string>();
/** Merkt sich die Website eines Betreibers (wird bei jeder Transitous-Antwort aufgerufen, schreibt nur bei Änderungen). */
export function learnAgency(name: string | undefined, url: string | undefined): void {
	const n = name?.trim();
	const d = domainOf(url);
	if (!n || !d || learned.get(n) === d) return;
	learned.set(n, d);
	try {
		getDb()
			.prepare(
				'INSERT INTO agency_sites (name, domain, seen_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET domain = excluded.domain, seen_at = excluded.seen_at WHERE agency_sites.manual = 0'
			)
			.run(n, d, Date.now());
	} catch {
		/* nie die Fahrplanabfrage stören */
	}
}

export type SiteSource = 'eigene' | 'hinterlegt' | 'transitous' | 'sammeladresse' | null;

/** Website zu einem Betreibernamen samt Herkunft. Reihenfolge: eigene Angabe, fest hinterlegt, von Transitous gelernt. */
export function siteFor(name: string): { domain: string | null; source: SiteSource; learned: string | null } {
	const n = name.trim();
	if (!n) return { domain: null, source: null, learned: null };
	const db = getDb();
	const row = db.prepare('SELECT domain, manual FROM agency_sites WHERE name = ?').get(n) as { domain: string; manual: number } | undefined;
	if (row?.manual) return { domain: row.domain, source: 'eigene', learned: null };
	const known = KNOWN.find(([re]) => re.test(n))?.[1];
	if (known) return { domain: known, source: 'hinterlegt', learned: row?.domain ?? null };
	if (!row) return { domain: null, source: null, learned: null };
	// Steht dieselbe Website bei vielen verschiedenen Betreibern, ist es eher ein Verbund oder Platzhalter → kein Icon
	const shared = (db.prepare('SELECT COUNT(*) AS c FROM agency_sites WHERE domain = ? AND manual = 0').get(row.domain) as { c: number }).c;
	return shared >= 4 ? { domain: null, source: 'sammeladresse', learned: row.domain } : { domain: row.domain, source: 'transitous', learned: row.domain };
}

export const domainFor = (name: string) => siteFor(name).domain;

/** Website eines Betreibers selbst festlegen (domain = null: eigene Angabe entfernen). */
export function setSite(name: string, domain: string | null) {
	const db = getDb();
	if (domain) db.prepare('INSERT INTO agency_sites (name, domain, seen_at, manual) VALUES (?, ?, ?, 1) ON CONFLICT(name) DO UPDATE SET domain = excluded.domain, manual = 1').run(name, domain, Date.now());
	else db.prepare('DELETE FROM agency_sites WHERE name = ? AND manual = 1').run(name);
	learned.delete(name);
}

/** Zwischengespeichertes Icon einer Domain verwerfen (beim nächsten Aufruf neu holen). */
export async function forgetIcon(domain: string) {
	const file = join(DIR, domain.replace(/[^a-z0-9.-]/g, '_'));
	const { rm } = await import('node:fs/promises');
	await rm(`${file}.json`, { force: true });
	await rm(`${file}.img`, { force: true });
}

function privateAddress(ip: string): boolean {
	if (ip.startsWith('::ffff:')) ip = ip.slice(7);
	if (isIP(ip) === 4) {
		const [a, b] = ip.split('.').map(Number);
		return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
	}
	const l = ip.toLowerCase();
	return l === '::' || l === '::1' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}

/** fetch mit Prüfung jeder Weiterleitung: nur https, nur öffentliche Adressen. */
async function safeFetch(url: string): Promise<Response | null> {
	let u = new URL(url);
	for (let hop = 0; hop < 5; hop++) {
		if (u.protocol !== 'https:' || !domainOf(u.href)) return null;
		const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
		if (!addrs.length || addrs.some((a) => privateAddress(a.address))) return null;
		const res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(8000) }).catch(() => null);
		if (!res) return null;
		if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
			u = new URL(res.headers.get('location')!, u);
			continue;
		}
		return res.ok ? res : null;
	}
	return null;
}

async function readLimited(res: Response, max: number): Promise<Buffer | null> {
	if (Number(res.headers.get('content-length') ?? 0) > max) return null;
	const reader = res.body?.getReader();
	if (!reader) return null;
	const parts: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > max) {
			await reader.cancel().catch(() => undefined);
			return null;
		}
		parts.push(value);
	}
	return Buffer.concat(parts);
}

function imageType(b: Buffer): string | null {
	if (b.length < 12) return null;
	if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return 'image/png';
	if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
	if (b.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
	if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
	return null;
}

/** Icon-Kandidaten aus der Startseite, das schärfste zuerst; /favicon.ico zuletzt. */
async function candidates(domain: string): Promise<string[]> {
	const out: { href: string; score: number }[] = [];
	for (const home of [`https://${domain}/`, `https://www.${domain}/`]) {
		const res = await safeFetch(home);
		if (!res || !(res.headers.get('content-type') ?? '').includes('html')) continue;
		const html = (await readLimited(res, 600 * 1024))?.toString('utf8') ?? '';
		const base = res.url || home;
		for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
			const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() ?? '';
			const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1];
			if (!href || !/\bicon\b|apple-touch-icon/.test(rel) || /\.svg(\?|$)/i.test(href) || /image\/svg/i.test(tag)) continue;
			const size = Number(/\bsizes\s*=\s*["']?(\d+)/i.exec(tag)?.[1] ?? 0);
			const score = rel.includes('apple-touch-icon') ? 200 : size ? Math.min(size, 192) : /\.ico(\?|$)/i.test(href) ? 20 : 30;
			try {
				out.push({ href: new URL(href, base).href, score });
			} catch {
				/* ungültige Adresse */
			}
		}
		if (out.length) break;
	}
	return [...out.sort((a, b) => b.score - a.score).map((c) => c.href), `https://${domain}/favicon.ico`, `https://www.${domain}/favicon.ico`];
}

async function download(domain: string): Promise<{ type: string; data: Buffer; via?: string } | null> {
	for (const href of await candidates(domain)) {
		let data: Buffer | null = null;
		if (href.startsWith('data:image/png;base64,')) data = Buffer.from(href.slice(22), 'base64');
		else {
			const res = await safeFetch(href);
			if (res) data = await readLimited(res, MAX_BYTES);
		}
		const type = data && data.length <= MAX_BYTES ? imageType(data) : null;
		if (type && data) return { type, data };
	}
	// Ersatz: Icon-Dienst von DuckDuckGo (antwortet mit 404, wenn er keins hat)
	const res = await safeFetch(`https://icons.duckduckgo.com/ip3/${domain}.ico`);
	const data = res ? await readLimited(res, MAX_BYTES) : null;
	const type = data ? imageType(data) : null;
	if (type && data) return { type, data, via: 'DuckDuckGo' };
	return null;
}

const inflight = new Map<string, Promise<{ type: string; data: Buffer } | null>>();

/** Icon einer Domain (aus dem Zwischenspeicher oder frisch geholt), null wenn keins zu finden ist. */
export async function iconFor(domain: string): Promise<{ type: string; data: Buffer } | null> {
	const file = join(DIR, domain.replace(/[^a-z0-9.-]/g, '_'));
	try {
		const meta = JSON.parse(await readFile(`${file}.json`, 'utf8')) as { type?: string; at: number; v?: number };
		if ((meta.type || (meta.v ?? 0) >= CACHE_V) && Date.now() - meta.at < (meta.type ? OK_TTL : NONE_TTL)) return meta.type ? { type: meta.type, data: await readFile(`${file}.img`) } : null;
	} catch {
		/* noch nicht im Zwischenspeicher */
	}
	let p = inflight.get(domain);
	if (!p) {
		p = (async () => {
			const icon = await download(domain).catch(() => null);
			try {
				mkdirSync(DIR, { recursive: true, mode: 0o700 });
				if (icon) await writeFile(`${file}.img`, icon.data);
				await writeFile(`${file}.json`, JSON.stringify({ type: icon?.type, at: Date.now(), v: CACHE_V }));
			} catch (e) {
				console.warn('[betreiber] Icon nicht speicherbar:', (e as Error).message);
			}
			console.log(`[betreiber] ${icon ? `Icon für ${domain} geladen${icon.via ? ` (über ${icon.via})` : ''}, ${Math.round(icon.data.length / 102.4) / 10} KB` : `kein Icon für ${domain} gefunden`}`);
			return icon;
		})().finally(() => inflight.delete(domain));
		inflight.set(domain, p);
	}
	return p;
}
