import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
	type AuthenticationResponseJSON,
	type RegistrationResponseJSON
} from '@simplewebauthn/server';
import { randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { ORIGIN } from '$app/env/private';
import { getDb } from './db.ts';
import { findUserById, secureCookies, sha256 } from './auth.ts';

// Passkeys sind fest an die Domain gebunden. Sie ergibt sich aus ORIGIN in der .env.
function relyingParty() {
	if (!ORIGIN) throw new Error('ORIGIN fehlt in der .env – ohne sie funktionieren Passkeys nicht.');
	return { origin: ORIGIN, rpID: new URL(ORIGIN).hostname };
}

const CHALLENGE_COOKIE = 'tt_wa';
const CHALLENGE_TTL = 5 * 60 * 1000;

type Purpose = 'register' | 'login';

function storeChallenge(cookies: Cookies, purpose: Purpose, challenge: string, userId: number | null) {
	const token = randomBytes(32).toString('base64url');
	const expires = Date.now() + CHALLENGE_TTL;
	getDb()
		.prepare('INSERT INTO webauthn_challenges (id, purpose, user_id, challenge, expires_at) VALUES (?, ?, ?, ?, ?)')
		.run(sha256(token), purpose, userId, challenge, expires);
	cookies.set(CHALLENGE_COOKIE, token, { path: '/', httpOnly: true, secure: secureCookies(), sameSite: 'strict', expires: new Date(expires) });
}

/** Holt die gespeicherte Challenge und entwertet sie sofort (nur einmal verwendbar). */
function takeChallenge(cookies: Cookies, purpose: Purpose) {
	const token = cookies.get(CHALLENGE_COOKIE);
	cookies.delete(CHALLENGE_COOKIE, { path: '/' });
	if (!token) return null;
	const id = sha256(token);
	const row = getDb().prepare('SELECT * FROM webauthn_challenges WHERE id = ?').get(id) as
		| { purpose: string; user_id: number | null; challenge: string; expires_at: number }
		| undefined;
	getDb().prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(id);
	if (!row || row.purpose !== purpose || row.expires_at <= Date.now()) return null;
	return row;
}

type PasskeyRow = {
	id: string;
	user_id: number;
	public_key: Buffer;
	counter: number;
	transports: string | null;
	name: string;
	device_type: string | null;
	backed_up: number;
	created_at: number;
	last_used_at: number | null;
};

export function listPasskeys(userId: number) {
	const rows = getDb()
		.prepare('SELECT id, name, created_at, last_used_at, backed_up FROM passkeys WHERE user_id = ? ORDER BY created_at')
		.all(userId) as Pick<PasskeyRow, 'id' | 'name' | 'created_at' | 'last_used_at' | 'backed_up'>[];
	return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at, synced: !!r.backed_up }));
}

export function renamePasskey(userId: number, id: string, name: string) {
	getDb().prepare('UPDATE passkeys SET name = ? WHERE id = ? AND user_id = ?').run(name, id, userId);
}

export function deletePasskey(userId: number, id: string) {
	getDb().prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').run(id, userId);
}

/** Stabile, zufällige Benutzerkennung für WebAuthn (verrät nicht den Benutzernamen). */
function webauthnUserId(userId: number): string {
	const user = findUserById(userId)!;
	const row = getDb().prepare('SELECT webauthn_user_id FROM users WHERE id = ?').get(userId) as { webauthn_user_id: string | null };
	if (row.webauthn_user_id) return row.webauthn_user_id;
	const id = randomBytes(32).toString('base64url');
	getDb().prepare('UPDATE users SET webauthn_user_id = ? WHERE id = ?').run(id, user.id);
	return id;
}

// ---------- Registrieren ----------

export async function beginRegistration(cookies: Cookies, userId: number) {
	const { rpID } = relyingParty();
	const user = findUserById(userId)!;
	const existing = getDb().prepare('SELECT id, transports FROM passkeys WHERE user_id = ?').all(userId) as {
		id: string;
		transports: string | null;
	}[];

	const options = await generateRegistrationOptions({
		rpName: 'TrainTracking',
		rpID,
		userName: user.username,
		userDisplayName: user.username,
		userID: Buffer.from(webauthnUserId(userId), 'base64url'),
		attestationType: 'none',
		excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports ? JSON.parse(p.transports) : undefined })),
		authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
	});
	storeChallenge(cookies, 'register', options.challenge, userId);
	return options;
}

export async function finishRegistration(cookies: Cookies, userId: number, response: RegistrationResponseJSON, name: string) {
	const { origin, rpID } = relyingParty();
	const challenge = takeChallenge(cookies, 'register');
	if (!challenge || challenge.user_id !== userId) return { ok: false as const, message: 'Zeit abgelaufen. Bitte erneut versuchen.' };

	let result;
	try {
		result = await verifyRegistrationResponse({
			response,
			expectedChallenge: challenge.challenge,
			expectedOrigin: origin,
			expectedRPID: rpID,
			requireUserVerification: true
		});
	} catch (e) {
		console.warn('[passkey] Registrierung abgelehnt:', (e as Error).message);
		return { ok: false as const, message: 'Der Passkey konnte nicht geprüft werden.' };
	}
	if (!result.verified) return { ok: false as const, message: 'Der Passkey konnte nicht geprüft werden.' };

	const { credential, credentialDeviceType, credentialBackedUp } = result.registrationInfo;
	getDb()
		.prepare(
			`INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, device_type, backed_up, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			credential.id,
			userId,
			Buffer.from(credential.publicKey),
			credential.counter,
			credential.transports ? JSON.stringify(credential.transports) : null,
			name,
			credentialDeviceType,
			credentialBackedUp ? 1 : 0,
			Date.now()
		);
	console.log(`[passkey] Neuer Passkey "${name}" für Benutzer ${userId} gespeichert`);
	return { ok: true as const };
}

// ---------- Anmelden ----------

export async function beginLogin(cookies: Cookies) {
	const { rpID } = relyingParty();
	// Ohne allowCredentials: der Browser bietet alle Passkeys für diese Domain an (kein Benutzername nötig).
	const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
	storeChallenge(cookies, 'login', options.challenge, null);
	return options;
}

/** Prüft die Passkey-Anmeldung. Gibt die Benutzer-ID zurück oder null. */
export async function finishLogin(cookies: Cookies, response: AuthenticationResponseJSON): Promise<number | null> {
	const { origin, rpID } = relyingParty();
	const challenge = takeChallenge(cookies, 'login');
	if (!challenge) return null;

	const passkey = getDb().prepare('SELECT * FROM passkeys WHERE id = ?').get(response.id) as PasskeyRow | undefined;
	if (!passkey) return null;

	// Die vom Gerät mitgeschickte Benutzerkennung muss zum gespeicherten Passkey passen.
	const userHandle = response.response.userHandle;
	if (userHandle && userHandle !== webauthnUserId(passkey.user_id)) return null;

	let result;
	try {
		result = await verifyAuthenticationResponse({
			response,
			expectedChallenge: challenge.challenge,
			expectedOrigin: origin,
			expectedRPID: rpID,
			requireUserVerification: true,
			credential: {
				id: passkey.id,
				publicKey: new Uint8Array(passkey.public_key),
				counter: passkey.counter,
				transports: passkey.transports ? JSON.parse(passkey.transports) : undefined
			}
		});
	} catch (e) {
		console.warn('[passkey] Anmeldung abgelehnt:', (e as Error).message);
		return null;
	}
	if (!result.verified) return null;

	getDb()
		.prepare('UPDATE passkeys SET counter = ?, backed_up = ?, last_used_at = ? WHERE id = ?')
		.run(result.authenticationInfo.newCounter, result.authenticationInfo.credentialBackedUp ? 1 : 0, Date.now(), passkey.id);
	return passkey.user_id;
}
