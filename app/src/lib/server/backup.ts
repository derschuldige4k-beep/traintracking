import Database from 'better-sqlite3';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { BACKUP_DIR, BACKUP_KEEP, DATABASE_PATH } from '$app/env/private';
import { getDb } from './db.ts';

/*
  Datensicherung der SQLite-Datenbank.
  - Konsistente Kopie im laufenden Betrieb (SQLite-Backup-API), danach Integritätsprüfung, dann gzip.
  - Täglich ab 3:30 Uhr (deutsche Zeit), nachgeholt beim nächsten Start, falls der Server aus war.
  - Zusätzlich manuell und vor riskanten Aktionen (Import, Import rückgängig).
  Die Sicherungen enthalten auch Passwort-Hash, 2FA-Geheimnis und Passkeys: nur für den App-Benutzer lesbar (0600),
  kein Download über die Weboberfläche.
*/

export const DIR = BACKUP_DIR || join(dirname(DATABASE_PATH), 'backups');
export type BackupKind = 'taeglich' | 'manuell' | 'vor-import';
const KEEP: Record<BackupKind, number> = { taeglich: BACKUP_KEEP, manuell: 10, 'vor-import': 5 };
const NAME = /^traintracking-(\d{4}-\d{2}-\d{2})(?:-(\d{4}))?-(taeglich|manuell|vor-import)\.db\.gz$/;

export type BackupInfo = { name: string; kind: BackupKind; size: number; createdAt: number };

const berlin = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function nowBerlin(t = Date.now()) {
	const p = Object.fromEntries(berlin.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
	return { date: `${p.year}-${p.month}-${p.day}`, hhmm: `${p.hour}${p.minute}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

let running: Promise<BackupInfo> | null = null;

/** Erstellt eine Sicherung. Läuft schon eine, wird auf diese gewartet. */
export function createBackup(kind: BackupKind): Promise<BackupInfo> {
	if (!running) running = doBackup(kind).finally(() => (running = null));
	return running;
}

async function doBackup(kind: BackupKind): Promise<BackupInfo> {
	await mkdir(DIR, { recursive: true, mode: 0o700 });
	await chmod(DIR, 0o700).catch(() => {}); // auch wenn der Ordner schon existierte
	const n = nowBerlin();
	const name = kind === 'taeglich' ? `traintracking-${n.date}-taeglich.db.gz` : `traintracking-${n.date}-${n.hhmm}-${kind}.db.gz`;
	const raw = join(DIR, `.${name}.${process.pid}.tmp`);
	const gz = join(DIR, `.${name}.${process.pid}.gz.tmp`);
	try {
		await getDb().backup(raw);
		// Kopie prüfen, bevor sie als Sicherung gilt
		// Kopie auf normales Journal umstellen, damit keine -wal/-shm-Dateien entstehen
		const fix = new Database(raw, { fileMustExist: true });
		fix.pragma('journal_mode = DELETE');
		fix.close();
		const check = new Database(raw, { readonly: true, fileMustExist: true });
		try {
			const res = check.pragma('quick_check', { simple: true });
			if (res !== 'ok') throw new Error(`Integritätsprüfung fehlgeschlagen: ${res}`);
		} finally {
			check.close();
		}
		await pipeline(createReadStream(raw), createGzip({ level: 6 }), createWriteStream(gz, { mode: 0o600 }));
		await chmod(gz, 0o600);
		await rename(gz, join(DIR, name));
	} finally {
		// Zwischenkopie samt SQLite-Hilfsdateien entfernen
		for (const f of [raw, `${raw}-wal`, `${raw}-shm`, `${raw}-journal`, gz]) await unlink(f).catch(() => {});
	}
	await prune();
	const st = await stat(join(DIR, name));
	console.log(`[sicherung] ${name} (${Math.round(st.size / 1024)} KB)`);
	return { name, kind, size: st.size, createdAt: st.mtimeMs };
}

export async function listBackups(): Promise<BackupInfo[]> {
	let names: string[];
	try {
		names = await readdir(DIR);
	} catch {
		return [];
	}
	const out: BackupInfo[] = [];
	for (const name of names) {
		const m = NAME.exec(name);
		if (!m) continue;
		const st = await stat(join(DIR, name));
		out.push({ name, kind: m[3] as BackupKind, size: st.size, createdAt: st.mtimeMs });
	}
	return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** Behält je Art die neuesten n Sicherungen; löscht nur Dateien, die dem Namensschema entsprechen. */
async function prune() {
	const all = await listBackups();
	for (const kind of Object.keys(KEEP) as BackupKind[]) {
		for (const b of all.filter((x) => x.kind === kind).slice(KEEP[kind])) await unlink(join(DIR, b.name)).catch(() => {});
	}
}

/** Tägliche Sicherung, sobald es nach 3:30 Uhr ist und heute noch keine erstellt wurde. */
export async function dailyBackupIfDue(t = Date.now()): Promise<BackupInfo | null> {
	const n = nowBerlin(t);
	const today = `traintracking-${n.date}-taeglich.db.gz`;
	const have = (await listBackups()).some((b) => b.name === today);
	if (have) return null;
	// Vor 3:30 Uhr nur, wenn gestern keine Sicherung entstand (Server war aus)
	if (n.minutes < 210) {
		const last = (await listBackups()).find((b) => b.kind === 'taeglich');
		if (last && t - last.createdAt < 30 * 3600000) return null;
	}
	return createBackup('taeglich');
}
