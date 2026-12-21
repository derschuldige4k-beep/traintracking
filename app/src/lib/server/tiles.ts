import { mkdir, readFile, rename, stat, writeFile, readdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DATABASE_PATH, TILE_URL } from '$app/env/private';

/*
  Kartenkacheln über den eigenen Server: Das Handy spricht nur mit TrainTracking, der Server holt die
  Kacheln bei OpenStreetMap und speichert sie unter <Datenordner>/tiles zwischen.
  OSM-Nutzungsregeln: erkennbarer User-Agent, höchstens 2 gleichzeitige Downloads, mindestens 7 Tage zwischenspeichern,
  kein Vorab-Herunterladen ganzer Gebiete, Quellenangabe in der Karte.
*/

const USER_AGENT = 'TrainTracking/1.0.1 (+https://github.com/derschuldige4k-beep/traintracking)';
const DIR = join(dirname(DATABASE_PATH), 'tiles');
const FRESH_MS = 14 * 24 * 3600 * 1000; // 14 Tage frisch
const PURGE_MS = 120 * 24 * 3600 * 1000; // nach 120 Tagen ohne Erneuerung löschen
const MAX_PARALLEL = 2;

export class TileError extends Error {}

let running = 0;
const queue: (() => void)[] = [];
const inflight = new Map<string, Promise<Buffer>>();

async function slot<T>(fn: () => Promise<T>): Promise<T> {
	if (running >= MAX_PARALLEL) await new Promise<void>((r) => queue.push(r));
	running++;
	try {
		return await fn();
	} finally {
		running--;
		queue.shift()?.();
	}
}

export function validTile(z: number, x: number, y: number): boolean {
	return Number.isInteger(z) && Number.isInteger(x) && Number.isInteger(y) && z >= 0 && z <= 19 && x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z;
}

async function download(z: number, x: number, y: number): Promise<Buffer> {
	const url = TILE_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
	const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'image/png,image/*' }, signal: AbortSignal.timeout(10_000) });
	if (!res.ok) throw new TileError(`Kachelserver antwortet mit ${res.status}`);
	const type = res.headers.get('content-type') ?? '';
	if (!type.startsWith('image/')) throw new TileError('Kachelserver liefert kein Bild');
	return Buffer.from(await res.arrayBuffer());
}

/** Kachel aus dem Zwischenspeicher oder frisch geladen; bei Fehlern notfalls die alte Kopie. */
export async function getTile(z: number, x: number, y: number): Promise<Buffer> {
	const file = join(DIR, String(z), String(x), `${y}.png`);
	let cached: Buffer | null = null;
	try {
		const st = await stat(file);
		cached = await readFile(file);
		if (Date.now() - st.mtimeMs < FRESH_MS) return cached;
	} catch {
		/* noch nicht da */
	}

	const key = `${z}/${x}/${y}`;
	let job = inflight.get(key);
	if (!job) {
		job = slot(() => download(z, x, y)).finally(() => inflight.delete(key));
		inflight.set(key, job);
	}
	try {
		const data = await job;
		await mkdir(dirname(file), { recursive: true });
		const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
		await writeFile(tmp, data);
		await rename(tmp, file);
		return data;
	} catch (err) {
		if (cached) return cached;
		console.warn(`[karte] Kachel ${key} nicht ladbar:`, (err as Error).message);
		throw err instanceof TileError ? err : new TileError('Kachel nicht erreichbar');
	}
}

/** Löscht lange nicht mehr erneuerte Kacheln (läuft täglich). */
export async function purgeTiles(): Promise<void> {
	const limit = Date.now() - PURGE_MS;
	let removed = 0;
	async function walk(dir: string) {
		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const e of entries) {
			const p = join(dir, e.name);
			if (e.isDirectory()) await walk(p);
			else if ((await stat(p)).mtimeMs < limit) {
				await unlink(p);
				removed++;
			}
		}
	}
	await walk(DIR);
	if (removed) console.log(`[karte] ${removed} alte Kacheln gelöscht`);
}
