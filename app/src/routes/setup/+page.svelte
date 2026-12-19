<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthCard from '#lib/components/AuthCard.svelte';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Ersteinrichtung – TrainTracking</title></svelte:head>

<AuthCard title="Ersteinrichtung" subtitle="Lege deinen Benutzer an. Das geht nur einmal.">
	{#if !data.tokenConfigured}
		<div class="infobar error" role="alert">
			<span class="dot">!</span>
			<span>SETUP_TOKEN fehlt in der .env-Datei (mind. 16 Zeichen). Container danach neu starten.</span>
		</div>
	{/if}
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
			<label for="token">Einrichtungs-Code</label>
			<input id="token" name="token" type="password" autocomplete="off" required />
			<span class="hint">Der Wert von SETUP_TOKEN aus der .env-Datei.</span>
		</div>
		<div class="field">
			<label for="username">Benutzername</label>
			<input id="username" name="username" autocomplete="username" required minlength="3" maxlength="32" value={form?.username ?? ''} />
		</div>
		<div class="field">
			<label for="password">Passwort</label>
			<input id="password" name="password" type="password" autocomplete="new-password" required minlength="12" />
			<span class="hint">Mindestens 12 Zeichen. Zwei-Faktor richtest du danach in den Einstellungen ein.</span>
		</div>
		<div class="field">
			<label for="password2">Passwort wiederholen</label>
			<input id="password2" name="password2" type="password" autocomplete="new-password" required minlength="12" />
		</div>
		<button class="btn primary" type="submit" disabled={busy || !data.tokenConfigured}>
			{busy ? 'Wird angelegt …' : 'Benutzer anlegen'}
		</button>
	</form>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
</style>
