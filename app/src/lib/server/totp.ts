import { createHmac, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';

// TOTP nach RFC 6238: SHA-1, 6 Ziffern, 30 Sekunden – das Format, das alle Authenticator-Apps verstehen.
const PERIOD = 30;
const DIGITS = 6;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
	let bits = 0;
	let value = 0;
	let out = '';
	for (const byte of buf) {
		value = (value << 8) | byte;
		bits += 8;
		while (bits >= 5) {
			out += ALPHABET[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
	return out;
}

export function base32Decode(input: string): Buffer {
	const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
	let bits = 0;
	let value = 0;
	const out: number[] = [];
	for (const ch of clean) {
		value = (value << 5) | ALPHABET.indexOf(ch);
		bits += 5;
		if (bits >= 8) {
			out.push((value >>> (bits - 8)) & 255);
			bits -= 8;
		}
	}
	return Buffer.from(out);
}

/** Neues Geheimnis mit 160 Bit Zufall. */
export function generateSecret(): string {
	return base32Encode(randomBytes(20));
}

function hotp(secret: Buffer, counter: number): string {
	const msg = Buffer.alloc(8);
	msg.writeBigUInt64BE(BigInt(counter));
	const h = createHmac('sha1', secret).update(msg).digest();
	const offset = h[h.length - 1] & 0x0f;
	const bin =
		((h[offset] & 0x7f) << 24) | ((h[offset + 1] & 0xff) << 16) | ((h[offset + 2] & 0xff) << 8) | (h[offset + 3] & 0xff);
	return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

export function currentStep(now = Date.now()): number {
	return Math.floor(now / 1000 / PERIOD);
}

/**
 * Prüft einen Code. Erlaubt ±1 Zeitfenster (Uhrabweichung) und lehnt Codes ab,
 * deren Zeitfenster nicht neuer ist als das zuletzt verwendete (keine Wiederverwendung).
 * Gibt das verwendete Zeitfenster zurück oder null.
 */
export function verifyTotp(secretB32: string, code: string, lastStep: number, now = Date.now()): number | null {
	const digits = code.replace(/\s/g, '');
	if (!/^\d{6}$/.test(digits)) return null;
	const secret = base32Decode(secretB32);
	const step = currentStep(now);
	for (const s of [step - 1, step, step + 1]) {
		if (s <= lastStep) continue;
		if (hotp(secret, s) === digits) return s;
	}
	return null;
}

/** Nur für Tests: aktueller Code zu einem Geheimnis. */
export function codeFor(secretB32: string, now = Date.now()): string {
	return hotp(base32Decode(secretB32), currentStep(now));
}

export function otpauthUrl(secretB32: string, username: string): string {
	const label = encodeURIComponent(`TrainTracking:${username}`);
	const params = new URLSearchParams({ secret: secretB32, issuer: 'TrainTracking', algorithm: 'SHA1', digits: '6', period: '30' });
	return `otpauth://totp/${label}?${params}`;
}

export function qrSvg(text: string): Promise<string> {
	return QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
}

/** Geheimnis in 4er-Gruppen für die manuelle Eingabe. */
export function formatSecret(secret: string): string {
	return secret.replace(/(.{4})/g, '$1 ').trim();
}
