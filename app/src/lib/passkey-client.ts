import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';

export { browserSupportsWebAuthn };

async function post(url: string, body: unknown) {
	const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.message ?? `Fehler ${res.status}`);
	return data;
}

/** Übersetzt typische WebAuthn-Fehler in verständliche Meldungen. */
function explain(e: unknown): string {
	const err = e as { name?: string; message?: string };
	if (err?.name === 'NotAllowedError') return 'Vorgang abgebrochen oder Zeit abgelaufen.';
	if (err?.name === 'InvalidStateError') return 'Auf diesem Gerät gibt es schon einen Passkey für TrainTracking.';
	if (err?.name === 'SecurityError') return 'Passkeys gehen nur über https und die richtige Adresse der App.';
	return err?.message || 'Unbekannter Fehler.';
}

export async function addPasskey(input: { password: string; code: string; name: string }): Promise<string | null> {
	try {
		const optionsJSON = await post('/einstellungen/passkeys/optionen', { password: input.password, code: input.code });
		const response = await startRegistration({ optionsJSON });
		await post('/einstellungen/passkeys/speichern', { response, name: input.name });
		return null;
	} catch (e) {
		return explain(e);
	}
}

export async function loginWithPasskey(): Promise<string | null> {
	try {
		const optionsJSON = await post('/login/passkey/optionen', {});
		const response = await startAuthentication({ optionsJSON });
		await post('/login/passkey/pruefen', { response });
		return null;
	} catch (e) {
		return explain(e);
	}
}
