import { findUserById, markTotpStep, useRecoveryCode } from './auth.ts';
import { verifyTotp } from './totp.ts';

/**
 * Prüft den zweiten Faktor: 6 Ziffern = TOTP-Code, sonst Wiederherstellungscode.
 * Ein verwendeter TOTP-Code bzw. Wiederherstellungscode kann danach nicht erneut benutzt werden.
 */
export function checkSecondFactor(userId: number, input: string): { ok: boolean; usedRecovery: boolean } {
	const user = findUserById(userId);
	if (!user?.totp_secret) return { ok: false, usedRecovery: false };

	const trimmed = input.trim();
	if (/^\d{3}\s?\d{3}$/.test(trimmed)) {
		const step = verifyTotp(user.totp_secret, trimmed, user.totp_last_step);
		if (step === null) return { ok: false, usedRecovery: false };
		markTotpStep(user.id, step);
		return { ok: true, usedRecovery: false };
	}

	return { ok: useRecoveryCode(user.id, trimmed), usedRecovery: true };
}
