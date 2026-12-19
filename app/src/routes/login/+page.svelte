<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import AuthCard from '#lib/components/AuthCard.svelte';
	import { browserSupportsWebAuthn, loginWithPasskey } from '#lib/passkey-client.ts';

	let { form } = $props();
	let busy = $state(false);
	let passkeySupported = $state(false);
	let passkeyBusy = $state(false);
	let passkeyError = $state<string | null>(null);

	onMount(() => {
		passkeySupported = browserSupportsWebAuthn();
	});

	async function passkey() {
		passkeyBusy = true;
		passkeyError = await loginWithPasskey();
		passkeyBusy = false;
		if (!passkeyError) await goto('/', { invalidateAll: true });
	}
</script>

<svelte:head><title>Anmelden – TrainTracking</title></svelte:head>

<AuthCard title="Anmelden">
	{#if passkeyError || form?.message}
		<div class="infobar error" role="alert"><span class="dot">!</span><span>{passkeyError ?? form?.message}</span></div>
	{/if}

	{#if passkeySupported}
		<button class="btn primary passkey" type="button" onclick={passkey} disabled={passkeyBusy}>
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4" /><path d="M2 21c1-4 4-6 7-6 1.5 0 2.8.4 3.9 1.1" /><circle cx="18" cy="15" r="2.5" /><path d="M18 17.5V22M18 20h2" /></svg>
			{passkeyBusy ? 'Warte auf Bestätigung …' : 'Mit Passkey anmelden'}
		</button>
		<div class="divider"><span>oder mit Passwort</span></div>
	{/if}

	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			passkeyError = null;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<div class="field">
			<label for="username">Benutzername</label>
			<input id="username" name="username" autocomplete="username" required value={form?.username ?? ''} />
		</div>
		<div class="field">
			<label for="password">Passwort</label>
			<input id="password" name="password" type="password" autocomplete="current-password" required />
		</div>
		<button class="btn {passkeySupported ? '' : 'primary'}" type="submit" disabled={busy}>{busy ? 'Anmelden …' : 'Anmelden'}</button>
	</form>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.divider {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--fg2);
		font-size: 13px;
	}
	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--stroke);
	}
</style>
