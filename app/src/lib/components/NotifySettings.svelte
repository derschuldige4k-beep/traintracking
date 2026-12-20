<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';

	type Device = { id: number; endpoint: string; label: string; created_at: number; last_ok: number | null };
	type Prefs = { plan: boolean; gleis: boolean; ankunft: boolean; fristen: boolean };
	let { devices, prefs }: { devices: Device[]; prefs: Prefs } = $props();

	let supported = $state(true);
	let permission = $state<NotificationPermission>('default');
	let endpoint = $state<string | null>(null);
	let installed = $state(false);
	let busy = $state(false);
	let message = $state<{ text: string; error?: boolean } | null>(null);
	const registered = $derived(!!endpoint && devices.some((d) => d.endpoint === endpoint));

	onMount(async () => {
		supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
		installed = matchMedia('(display-mode: standalone)').matches;
		if (!supported) return;
		permission = Notification.permission;
		const reg = await navigator.serviceWorker.getRegistration();
		endpoint = (await reg?.pushManager.getSubscription())?.endpoint ?? null;
	});

	function keyBytes(b64: string): Uint8Array {
		const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
		return Uint8Array.from(s, (c) => c.charCodeAt(0));
	}
	function deviceLabel(): string {
		const ua = navigator.userAgent;
		const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Gerät';
		const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
		return `${os} · ${br}${installed ? ' (App)' : ''}`;
	}

	async function enable() {
		busy = true;
		message = null;
		try {
			permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				message = { text: 'Benachrichtigungen wurden nicht erlaubt. Du kannst das in den Browser- bzw. App-Einstellungen ändern.', error: true };
				return;
			}
			const reg = await navigator.serviceWorker.ready;
			const { publicKey } = await (await fetch('/api/push')).json();
			let sub = await reg.pushManager.getSubscription();
			if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource });
			const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...sub.toJSON(), label: deviceLabel() }) });
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Speichern fehlgeschlagen.');
			endpoint = sub.endpoint;
			await invalidateAll();
			message = { text: 'Benachrichtigungen sind auf diesem Gerät eingerichtet.' };
		} catch (e) {
			message = { text: `Einrichten fehlgeschlagen: ${(e as Error).message}`, error: true };
		} finally {
			busy = false;
		}
	}

	async function disable() {
		busy = true;
		try {
			const reg = await navigator.serviceWorker.getRegistration();
			const sub = await reg?.pushManager.getSubscription();
			if (sub) {
				await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
				await sub.unsubscribe();
			}
			endpoint = null;
			await invalidateAll();
			message = { text: 'Auf diesem Gerät abgeschaltet.' };
		} finally {
			busy = false;
		}
	}

	async function test() {
		busy = true;
		try {
			const r = await (await fetch('/api/push/test', { method: 'POST' })).json();
			message = r.sent ? { text: `Testnachricht an ${r.sent} ${r.sent === 1 ? 'Gerät' : 'Geräte'} gesendet.` } : { text: 'Kein Gerät hat die Nachricht angenommen.', error: true };
		} catch {
			message = { text: 'Senden fehlgeschlagen.', error: true };
		} finally {
			busy = false;
		}
	}

	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	const OPTIONS: { key: keyof Prefs; label: string; hint: string }[] = [
		{ key: 'plan', label: 'Abfahrt geplanter Fahrten', hint: '10 Minuten vorher, mit Gleis und Verspätung' },
		{ key: 'gleis', label: 'Gleiswechsel', hint: 'bei Einstieg und Ausstieg der laufenden Fahrt' },
		{ key: 'ankunft', label: 'Ankunft', hint: '5 Minuten vorher, mit Link zu den Anschlüssen' },
		{ key: 'fristen', label: 'Entschädigung', hint: 'wenn eine möglich ist und eine Woche vor Ablauf der Frist' }
	];
</script>

<div class="card block" id="benachrichtigungen">
	{#if !supported}
		<p class="hint-small">Dieser Browser unterstützt keine Benachrichtigungen.</p>
	{:else}
		<div class="row">
			<div>
				<div class="value">Dieses Gerät</div>
				<div class="status" class:ok={registered && permission === 'granted'}>
					{#if permission === 'denied'}Im Browser blockiert{:else if registered}Eingerichtet{:else}Nicht eingerichtet{/if}
				</div>
			</div>
			{#if registered}
				<div class="btns">
					<button class="btn" type="button" onclick={test} disabled={busy}>Test</button>
					<button class="btn" type="button" onclick={disable} disabled={busy}>Abschalten</button>
				</div>
			{:else}
				<button class="btn primary" type="button" onclick={enable} disabled={busy || permission === 'denied'}>Einrichten</button>
			{/if}
		</div>
		{#if message}
			<div class="infobar" class:error={message.error} role="status"><span class="dot" aria-hidden="true">{message.error ? '!' : '✓'}</span><span>{message.text}</span></div>
		{/if}
		{#if !installed}
			<p class="hint-small">Tipp: Für zuverlässige Benachrichtigungen TrainTracking als App installieren (Chrome-Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“).</p>
		{/if}
	{/if}

	<form method="POST" action="?/benachrichtigungen" class="prefs" use:enhance={keep}>
		{#each OPTIONS as o (o.key)}
			<label class="pref">
				<input type="checkbox" name={o.key} checked={prefs[o.key]} onchange={(e) => (e.currentTarget.form as HTMLFormElement).requestSubmit()} />
				<span><strong>{o.label}</strong><small>{o.hint}</small></span>
			</label>
		{/each}
	</form>

	{#if devices.length}
		<ul class="devices">
			{#each devices as d (d.id)}
				<li>
					<span>{d.label || 'Gerät'}{d.endpoint === endpoint ? ' · dieses' : ''}<small>seit {new Date(d.created_at).toLocaleDateString('de-DE')}{d.last_ok ? ` · zuletzt zugestellt ${new Date(d.last_ok).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</small></span>
					<form method="POST" action="?/geraetEntfernen" use:enhance={keep}>
						<input type="hidden" name="id" value={d.id} />
						<button class="btn" type="submit" aria-label="{d.label} entfernen">Entfernen</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="hint-small">Die Nachrichten laufen verschlüsselt über den Push-Dienst deines Browsers (bei Chrome: Google). Der sieht nur, dass eine Nachricht kommt, nicht den Inhalt.</p>
</div>

<style>
	.block {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.value {
		font-weight: 600;
	}
	.status {
		font-size: 12px;
		color: var(--fg2);
	}
	.status.ok {
		color: var(--success);
		font-weight: 600;
	}
	.hint-small {
		margin: 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.btns {
		display: flex;
		gap: 6px;
	}
	.prefs {
		display: flex;
		flex-direction: column;
		border-top: 1px solid var(--stroke);
		padding-top: 6px;
	}
	.pref {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		padding: 8px 0;
		min-height: 44px;
		cursor: pointer;
	}
	.pref input {
		margin-top: 3px;
		width: 18px;
		height: 18px;
		flex: none;
	}
	.pref span {
		display: flex;
		flex-direction: column;
	}
	.pref strong {
		font-weight: 600;
		font-size: 14px;
	}
	.pref small {
		color: var(--fg2);
		font-size: 12px;
	}
	.devices {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--stroke);
	}
	.devices li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		padding: 8px 0;
		font-size: 14px;
	}
	.devices li + li {
		border-top: 1px solid var(--stroke);
	}
	.devices small {
		display: block;
		color: var(--fg2);
		font-size: 12px;
	}
</style>
