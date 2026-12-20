<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { addPasskey, browserSupportsWebAuthn } from '#lib/passkey-client.ts';

	type Passkey = { id: string; name: string; createdAt: number; lastUsedAt: number | null; synced: boolean };
	let { passkeys, totpEnabled }: { passkeys: Passkey[]; totpEnabled: boolean } = $props();

	let supported = $state(true);
	let adding = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let success = $state<string | null>(null);
	let renaming = $state<string | null>(null);

	let name = $state('');
	let password = $state('');
	let code = $state('');

	const fmt = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

	onMount(() => {
		supported = browserSupportsWebAuthn();
		const ua = navigator.userAgent;
		name = /Android/i.test(ua) ? 'Android-Handy' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows-PC' : /Mac/i.test(ua) ? 'Mac' : 'Mein Gerät';
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = null;
		success = null;
		error = await addPasskey({ password, code, name });
		busy = false;
		if (!error) {
			success = `Passkey „${name}“ gespeichert. Du kannst dich jetzt damit anmelden.`;
			adding = false;
			password = '';
			code = '';
			await invalidateAll();
		}
	}
</script>

<div class="row">
	<div>
		<div class="value">Passkeys</div>
		<div class="status" class:ok={passkeys.length > 0}>
			{passkeys.length === 0 ? 'Keine eingerichtet' : `${passkeys.length} eingerichtet`}
		</div>
	</div>
	{#if supported && !adding}
		<button class="btn primary" type="button" onclick={() => ((adding = true), (success = null))}>Hinzufügen</button>
	{/if}
</div>

{#if !supported}
	<p class="hint">Dieser Browser unterstützt keine Passkeys.</p>
{/if}

{#if success}
	<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>{success}</span></div>
{/if}

{#if passkeys.length > 0}
	<ul class="list">
		{#each passkeys as p (p.id)}
			<li>
				{#if renaming === p.id}
					<form method="POST" action="?/passkeyRename" class="rename" use:enhance={() => async ({ update }) => { await update(); renaming = null; }}>
						<input type="hidden" name="id" value={p.id} />
						<label class="sr-only" for="pk-{p.id}">Neuer Name</label>
						<input id="pk-{p.id}" name="name" value={p.name} maxlength="40" required />
						<button class="btn" type="submit">Speichern</button>
					</form>
				{:else}
					<div class="info">
						<span class="pname">{p.name}</span>
						<span class="meta">
							Angelegt {fmt(p.createdAt)} · {p.lastUsedAt ? `zuletzt genutzt ${fmt(p.lastUsedAt)}` : 'noch nicht genutzt'}{p.synced ? ' · synchronisiert' : ''}
						</span>
					</div>
					<div class="item-actions">
						<button class="btn small" type="button" onclick={() => (renaming = p.id)} aria-label="{p.name} umbenennen">Umbenennen</button>
						<form method="POST" action="?/passkeyDelete" use:enhance={({ cancel }) => { if (!confirm(`Passkey „${p.name}“ entfernen?`)) cancel(); }}>
							<input type="hidden" name="id" value={p.id} />
							<button class="btn small danger" type="submit" aria-label="{p.name} entfernen">Entfernen</button>
						</form>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if adding}
	<form class="sub" onsubmit={submit}>
		<p>Zur Sicherheit bestätigen, danach fragt dein Gerät nach Fingerabdruck, Gesicht oder PIN.</p>
		{#if error}<div class="infobar error" role="alert"><span class="dot">!</span><span>{error}</span></div>{/if}
		<div class="field">
			<label for="pk-name">Name des Passkeys</label>
			<input id="pk-name" bind:value={name} maxlength="40" required />
		</div>
		<div class="field">
			<label for="pk-pass">Passwort</label>
			<input id="pk-pass" type="password" autocomplete="current-password" bind:value={password} required />
		</div>
		{#if totpEnabled}
			<div class="field">
				<label for="pk-code">Code aus der App</label>
				<input id="pk-code" inputmode="numeric" autocomplete="one-time-code" bind:value={code} required />
			</div>
		{/if}
		<div class="actions">
			<button class="btn" type="button" onclick={() => ((adding = false), (error = null))}>Abbrechen</button>
			<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Warte auf Gerät …' : 'Passkey erstellen'}</button>
		</div>
	</form>
{/if}

<style>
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
	.hint {
		margin: 0;
		font-size: 13px;
		color: var(--fg2);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
		padding: 8px 10px;
		border-radius: var(--radius-sm);
		background: var(--subtle);
	}
	.info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.pname {
		font-weight: 600;
	}
	.meta {
		font-size: 12px;
		color: var(--fg2);
	}
	.item-actions {
		display: flex;
		gap: 6px;
	}
	.btn.small {
		height: 36px;
		padding: 0 10px;
		font-size: 13px;
	}
	.rename {
		display: flex;
		gap: 8px;
		width: 100%;
	}
	.rename input[name='name'] {
		flex: 1;
		min-width: 0;
		height: 40px;
		padding: 0 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		border-bottom: 2px solid var(--accent);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
	}
	.sub {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 4px;
		border-top: 1px solid var(--stroke);
	}
	.sub p {
		margin: 8px 0 0;
		font-size: 13px;
		color: var(--fg2);
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.actions .btn {
		flex: 1;
	}
</style>
