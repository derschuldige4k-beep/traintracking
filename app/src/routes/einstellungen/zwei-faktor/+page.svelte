<script lang="ts">
	import { enhance } from '$app/forms';
	import RecoveryCodes from '#lib/components/RecoveryCodes.svelte';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Zwei-Faktor einrichten – TrainTracking</title></svelte:head>

<a class="back" href="/einstellungen">← Einstellungen</a>

{#if form && 'codes' in form && form.codes}
	<h1>Zwei-Faktor ist aktiv</h1>
	<p class="lead">Ab jetzt fragt die Anmeldung nach dem Code aus deiner App.</p>
	<RecoveryCodes codes={form.codes} />
	<a class="btn primary" href="/einstellungen">Fertig</a>
{:else if data.enabled}
	<h1>Zwei-Faktor ist bereits aktiv</h1>
	<a class="btn" href="/einstellungen">Zurück zu den Einstellungen</a>
{:else}
	<h1>Zwei-Faktor einrichten</h1>

	<section class="card step">
		<h2>1. QR-Code scannen</h2>
		<p>Mit einer Authenticator-App, z. B. Aegis, 2FAS, Google Authenticator oder Bitwarden.</p>
		<div class="qr" aria-label="QR-Code für die Authenticator-App" role="img">{@html data.qr}</div>
		<details>
			<summary>Code lässt sich nicht scannen?</summary>
			<p>Gib diesen Schlüssel manuell in der App ein (zeitbasiert, 6 Ziffern, 30 Sekunden):</p>
			<code class="secret">{data.secret}</code>
		</details>
	</section>

	<section class="card step">
		<h2>2. Code bestätigen</h2>
		{#if form?.message}
			<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
		{/if}
		<form
			method="POST"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<div class="field">
				<label for="code">6-stelliger Code aus der App</label>
				<input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required />
			</div>
			<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Prüfen …' : 'Aktivieren'}</button>
		</form>
	</section>
{/if}

<style>
	.back {
		font-size: 14px;
		text-decoration: none;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
	}
	.lead {
		margin: -8px 0 0;
		color: var(--fg2);
	}
	.step {
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.step p {
		margin: 0;
		color: var(--fg2);
		font-size: 14px;
	}
	.qr {
		width: 220px;
		height: 220px;
		padding: 8px;
		background: #fff;
		border-radius: var(--radius);
		align-self: center;
	}
	.qr :global(svg) {
		width: 100%;
		height: 100%;
		display: block;
	}
	details summary {
		cursor: pointer;
		color: var(--accent);
		font-size: 14px;
		min-height: 32px;
	}
	details p {
		margin-top: 8px !important;
	}
	.secret {
		display: block;
		margin-top: 8px;
		padding: 10px 12px;
		border-radius: var(--radius-sm);
		background: var(--subtle);
		font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
		font-size: 15px;
		word-break: break-all;
		user-select: all;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	#code {
		font-size: 20px;
		letter-spacing: 0.08em;
	}
	a.btn {
		text-decoration: none;
	}
</style>
