import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { createBackup, DIR as BACKUP_DIR, listBackups } from '#lib/server/backup.ts';
import {
	disableTotp,
	findUserById,
	generateRecoveryCodes,
	isRateLimited,
	recordFailure,
	remainingRecoveryCodes,
	verifyPassword
} from '#lib/server/auth.ts';
import { deletePasskey, listPasskeys, renamePasskey } from '#lib/server/passkeys.ts';
import { getMapStyle, getSkin, getTheme, isMapStyle, isSkin, isTheme, setMapStyle, setSkin, setTheme } from '#lib/server/settings.ts';
import { checkSecondFactor } from '#lib/server/twofactor.ts';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	const user = findUserById(locals.user!.id)!;
	return {
		theme: getTheme(cookies, user.id),
		skin: getSkin(cookies, user.id),
		mapStyle: getMapStyle(user.id),
		totpEnabled: !!user.totp_secret,
		recoveryLeft: user.totp_secret ? remainingRecoveryCodes(user.id) : 0,
		usedRecovery: url.searchParams.has('wiederherstellung'),
		passkeys: listPasskeys(user.id),
		backups: (await listBackups()).slice(0, 8),
		backupDir: BACKUP_DIR
	};
};

export const actions: Actions = {
	theme: async ({ request, cookies, locals }) => {
		const form = await request.formData();
		const theme = form.get('theme');
		if (!isTheme(theme)) return fail(400, { message: 'Unbekannte Farbwahl.' });
		setTheme(cookies, locals.user!.id, theme);
		return { saved: true };
	},

	design: async ({ request, cookies, locals }) => {
		const form = await request.formData();
		const skin = form.get('design');
		if (!isSkin(skin)) return fail(400, { message: 'Unbekanntes Design.' });
		setSkin(cookies, locals.user!.id, skin);
		return { saved: true };
	},

	sichern: async () => {
		try {
			const b = await createBackup('manuell');
			return { section: 'sicherung', backup: b.name };
		} catch (e) {
			console.error('[sicherung] fehlgeschlagen:', e);
			return fail(500, { section: 'sicherung', message: 'Sicherung fehlgeschlagen. Details stehen im Container-Log.' });
		}
	},

	karte: async ({ request, locals }) => {
		const form = await request.formData();
		const style = form.get('karte');
		if (!isMapStyle(style)) return fail(400, { message: 'Unbekannte Kartendarstellung.' });
		setMapStyle(locals.user!.id, style);
		return { saved: true };
	},

	passkeyRename: async ({ request, locals }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim().slice(0, 40);
		if (!name) return fail(400, { section: 'passkey', message: 'Bitte einen Namen eingeben.' });
		renamePasskey(locals.user!.id, String(form.get('id') ?? ''), name);
		return { section: 'passkey' };
	},

	passkeyDelete: async ({ request, locals }) => {
		const form = await request.formData();
		deletePasskey(locals.user!.id, String(form.get('id') ?? ''));
		return { section: 'passkey' };
	},

	// Neue Wiederherstellungscodes: nur mit gültigem Code aus der App (oder einem alten Wiederherstellungscode).
	regenerate: async ({ request, locals, getClientAddress }) => {
		const ip = getClientAddress();
		if (isRateLimited(ip)) return fail(429, { section: 'regenerate', message: 'Zu viele Fehlversuche. Bitte später erneut versuchen.' });

		const form = await request.formData();
		const code = String(form.get('code') ?? '');
		if (!checkSecondFactor(locals.user!.id, code).ok) {
			recordFailure(ip);
			return fail(400, { section: 'regenerate', message: 'Der Code ist falsch.' });
		}
		return { section: 'regenerate', codes: generateRecoveryCodes(locals.user!.id) };
	},

	// Zwei-Faktor abschalten: Passwort UND Code nötig.
	disable: async ({ request, locals, getClientAddress }) => {
		const ip = getClientAddress();
		if (isRateLimited(ip)) return fail(429, { section: 'disable', message: 'Zu viele Fehlversuche. Bitte später erneut versuchen.' });

		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const code = String(form.get('code') ?? '');
		const user = findUserById(locals.user!.id)!;

		const passwordOk = await verifyPassword(user.password_hash, password);
		if (!passwordOk || !checkSecondFactor(user.id, code).ok) {
			recordFailure(ip);
			return fail(400, { section: 'disable', message: 'Passwort oder Code ist falsch.' });
		}
		disableTotp(user.id);
		console.log(`[auth] Zwei-Faktor für Benutzer ${user.username} deaktiviert`);
		return { section: 'disable', disabled: true };
	}
};
