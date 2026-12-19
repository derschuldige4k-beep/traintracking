<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthCard from '#lib/components/AuthCard.svelte';

	let { form } = $props();
	let busy = $state(false);
	let recovery = $state(false);
</script>

<svelte:head><title>Bestätigen – TrainTracking</title></svelte:head>

<AuthCard
	title="Bestätigen"
	subtitle={recovery
		? 'Gib einen deiner Wiederherstellungscodes ein. Jeder Code funktioniert nur einmal.'
		: 'Gib den 6-stelligen Code aus deiner Authenticator-App ein.'}
>
	{#if form?.message}
		<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
	{/if}

	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<div class="field">
			{#if recovery}
				<label for="code">Wiederherstellungscode</label>
				<input id="code" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="xxxxx-xxxxx" required />
			{:else}
				<label for="code">Code</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{'{6,7}'}" maxlength="7" placeholder="123 456" required autofocus />
			{/if}
		</div>
		<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Prüfen …' : 'Anmelden'}</button>
	</form>

	<button class="link" type="button" onclick={() => (recovery = !recovery)}>
		{recovery ? 'Doch den Code aus der App verwenden' : 'Kein Zugriff auf die App? Wiederherstellungscode verwenden'}
	</button>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.link {
		background: none;
		border: 0;
		padding: 8px 0;
		color: var(--accent);
		font: inherit;
		font-size: 14px;
		text-align: left;
		cursor: pointer;
		min-height: 44px;
	}
	#code {
		font-size: 20px;
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
	}
</style>
