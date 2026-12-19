import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { ORIGIN, SESSION_DAYS, SETUP_TOKEN } from '$app/env/private';
import { getDb } from './db';

export const SESSION_COOKIE = 'tt_session';
const DAY = 24 * 60 * 60 * 1000;

const sessionDays = () => SESSION_DAYS;

/** Cookies nur über HTTPS senden, außer ORIGIN ist ausdrücklich http:// (lokaler Test). */
export function secureCookies(): boolean {
	return !ORIGIN.startsWith('http://');
}

// ---------- Passwörter ----------

// Argon2id mit den Standard-Parametern der Bibliothek (memory-hard, Stand der Technik).
export function hashPassword(password: string): Promise<string> {
	return hash(password);
}

// Vorab berechneter Hash, damit eine Anmeldung mit unbekanntem Namen gleich lange dauert.
let dummyHash: Promise<string> | null = null;

export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
	if (!stored) {
		dummyHash ??= hash('dummy-passwort-zum-zeitausgleich');
		await verify(await dummyHash, password).catch(() => false);
		return false;
	}
	return verify(stored, password).catch(() => false);
}

export function passwordProblem(password: string): string | null {
	if (password.length < 12) return 'Das Passwort muss mindestens 12 Zeichen lang sein.';
	if (password.length > 256) return 'Das Passwort ist zu lang (max. 256 Zeichen).';
	return null;
}

// ---------- Benutzer ----------

export function userCount(): number {
	return (getDb().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

type UserRow = {
	id: number;
	username: string;
	password_hash: string;
	totp_secret: string | null;
	totp_pending_secret: string | null;
	totp_last_step: number;
};

export function findUserByName(username: string) {
	return getDb().prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
}

export function findUserById(id: number) {
	return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export async function createUser(username: string, password: string): Promise<number> {
	const passwordHash = await hashPassword(password);
	const res = getDb()
		.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
		.run(username, passwordHash, Date.now());
	return Number(res.lastInsertRowid);
}

// ---------- Sitzungen ----------

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Legt eine Sitzung an und setzt das Cookie. In der DB liegt nur der Hash des Tokens. */
export function createSession(cookies: Cookies, userId: number, userAgent: string | null) {
	const token = randomBytes(32).toString('base64url');
	const now = Date.now();
	const expires = now + sessionDays() * DAY;
	getDb()
		.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
		.run(sha256(token), userId, now, expires, userAgent?.slice(0, 200) ?? null);
	setSessionCookie(cookies, token, expires);
}

function setSessionCookie(cookies: Cookies, token: string, expires: number) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: secureCookies(),
		sameSite: 'lax',
		expires: new Date(expires)
	});
}

/** Prüft das Cookie. Verlängert die Sitzung automatisch, wenn sie zur Hälfte abgelaufen ist. */
export function validateSession(cookies: Cookies) {
	const token = cookies.get(SESSION_COOKIE);
	if (!token) return null;

	const id = sha256(token);
	const row = getDb()
		.prepare(
			`SELECT s.id, s.expires_at, u.id AS user_id, u.username
			 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
		)
		.get(id) as { id: string; expires_at: number; user_id: number; username: string } | undefined;

	const now = Date.now();
	if (!row || row.expires_at <= now) {
		if (row) getDb().prepare('DELETE FROM sessions WHERE id = ?').run(id);
		cookies.delete(SESSION_COOKIE, { path: '/' });
		return null;
	}

	const lifetime = sessionDays() * DAY;
	if (row.expires_at - now < lifetime / 2) {
		const expires = now + lifetime;
		getDb().prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(expires, id);
		setSessionCookie(cookies, token, expires);
	}

	return { sessionId: id, user: { id: row.user_id, username: row.username } };
}

export function deleteSession(cookies: Cookies, sessionId: string | null) {
	if (sessionId) getDb().prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function purgeExpired() {
	const now = Date.now();
	getDb().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
	getDb().prepare('DELETE FROM login_challenges WHERE expires_at <= ?').run(now);
	getDb().prepare('DELETE FROM webauthn_challenges WHERE expires_at <= ?').run(now);
}

// ---------- Anmelde-Zwischenschritt (Passwort ok, Zwei-Faktor fehlt noch) ----------

export const CHALLENGE_COOKIE = 'tt_2fa';
const CHALLENGE_TTL = 5 * 60 * 1000;
const CHALLENGE_MAX_ATTEMPTS = 5;

export function createChallenge(cookies: Cookies, userId: number) {
	const token = randomBytes(32).toString('base64url');
	const expires = Date.now() + CHALLENGE_TTL;
	getDb().prepare('DELETE FROM login_challenges WHERE user_id = ?').run(userId);
	getDb().prepare('INSERT INTO login_challenges (id, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires);
	cookies.set(CHALLENGE_COOKIE, token, {
		path: '/login',
		httpOnly: true,
		secure: secureCookies(),
		sameSite: 'lax',
		expires: new Date(expires)
	});
}

/** Liefert den offenen Zwischenschritt, sofern gültig. */
export function getChallenge(cookies: Cookies) {
	const token = cookies.get(CHALLENGE_COOKIE);
	if (!token) return null;
	const row = getDb()
		.prepare('SELECT id, user_id, expires_at, attempts FROM login_challenges WHERE id = ?')
		.get(sha256(token)) as { id: string; user_id: number; expires_at: number; attempts: number } | undefined;
	if (!row || row.expires_at <= Date.now() || row.attempts >= CHALLENGE_MAX_ATTEMPTS) {
		if (row) getDb().prepare('DELETE FROM login_challenges WHERE id = ?').run(row.id);
		cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
		return null;
	}
	return row;
}

export function failChallenge(id: string) {
	getDb().prepare('UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ?').run(id);
}

export function clearChallenge(cookies: Cookies, id: string) {
	getDb().prepare('DELETE FROM login_challenges WHERE id = ?').run(id);
	cookies.delete(CHALLENGE_COOKIE, { path: '/login' });
}

// ---------- Wiederherstellungscodes ----------

const RC_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // ohne leicht verwechselbare Zeichen (i, l, o, 0, 1)

function normalizeRecovery(code: string) {
	return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Erzeugt 10 neue Codes (ersetzt alle alten) und gibt sie im Klartext zurück – nur dieses eine Mal. */
export function generateRecoveryCodes(userId: number): string[] {
	const codes: string[] = [];
	for (let i = 0; i < 10; i++) {
		const bytes = randomBytes(10);
		let c = '';
		for (const b of bytes) c += RC_ALPHABET[b % RC_ALPHABET.length];
		codes.push(`${c.slice(0, 5)}-${c.slice(5)}`);
	}
	const db = getDb();
	db.transaction(() => {
		db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
		const ins = db.prepare('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)');
		for (const c of codes) ins.run(userId, sha256(normalizeRecovery(c)));
	})();
	return codes;
}

/** Prüft einen Wiederherstellungscode und entwertet ihn bei Erfolg. */
export function useRecoveryCode(userId: number, code: string): boolean {
	const norm = normalizeRecovery(code);
	if (norm.length !== 10) return false;
	const res = getDb()
		.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL')
		.run(Date.now(), userId, sha256(norm));
	return res.changes === 1;
}

export function remainingRecoveryCodes(userId: number): number {
	return (
		getDb().prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(userId) as {
			n: number;
		}
	).n;
}

// ---------- Zwei-Faktor (TOTP) verwalten ----------

export function setPendingTotp(userId: number, secret: string) {
	getDb().prepare('UPDATE users SET totp_pending_secret = ? WHERE id = ?').run(secret, userId);
}

export function activateTotp(userId: number, secret: string, step: number) {
	getDb()
		.prepare('UPDATE users SET totp_secret = ?, totp_pending_secret = NULL, totp_last_step = ? WHERE id = ?')
		.run(secret, step, userId);
}

export function markTotpStep(userId: number, step: number) {
	getDb().prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, userId);
}

export function disableTotp(userId: number) {
	const db = getDb();
	db.transaction(() => {
		db.prepare('UPDATE users SET totp_secret = NULL, totp_pending_secret = NULL, totp_last_step = 0 WHERE id = ?').run(userId);
		db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
	})();
}

// ---------- Schutz gegen Durchprobieren ----------

// Max. 5 Fehlversuche pro IP in 15 Minuten. Liegt nur im Speicher; ein Neustart setzt es zurück.
const WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();

export function isRateLimited(ip: string): boolean {
	const now = Date.now();
	const recent = (fails.get(ip) ?? []).filter((t) => now - t < WINDOW);
	fails.set(ip, recent);
	return recent.length >= MAX_FAILS;
}

export function recordFailure(ip: string) {
	const list = fails.get(ip) ?? [];
	list.push(Date.now());
	fails.set(ip, list);
}

export function clearFailures(ip: string) {
	fails.delete(ip);
}

// ---------- Ersteinrichtung ----------

/** Vergleicht den eingegebenen Einrichtungs-Code zeitkonstant mit SETUP_TOKEN aus der .env. */
export function setupTokenValid(input: string): boolean {
	const expected = SETUP_TOKEN;
	if (expected.length < 16) return false;
	const a = Buffer.from(sha256(input));
	const b = Buffer.from(sha256(expected));
	return timingSafeEqual(a, b);
}

export function setupTokenConfigured(): boolean {
	return SETUP_TOKEN.length >= 16;
}
