<script lang="ts">
	import { enhance } from '$app/forms';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';

	let { data, form } = $props();

	const SOURCE: Record<string, string> = {
		eigene: 'von dir festgelegt',
		hinterlegt: 'in der App hinterlegt',
		transitous: 'von Transitous',
		sammeladresse: 'Transitous nennt nur eine Sammeladresse'
	};
	const day = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { month: 'short', year: 'numeric', timeZone: 'Europe/Berlin' });
	let filter = $state('');
	const shown = $derived(data.operators.filter((o) => !filter.trim() || o.name.toLowerCase().includes(filter.trim().toLowerCase())));
	let open = $state<string | null>(null);
	// Nach dem Speichern das Icon neu laden lassen (der Browser hält es sonst im Zwischenspeicher)
	let bust = $state(0);
	const keep = () => async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
		await update({ reset: false });
		if (result.type === 'success') {
			bust++;
			open = null;
		}
	};
</script>

<svelte:head><title>Betreiber-Icons – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/einstellungen" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Betreiber-Icons</h1>
</div>

<p class="hint">
	Das Icon kommt von der Website des Betreibers. Fehlt eins oder stimmt es nicht, trag die Website selbst ein (z. B. <code>avg.info</code>).
	Der Server holt das Icon einmal ab; klappt das nicht direkt, über den Icon-Dienst von DuckDuckGo.
</p>

{#if form && 'message' in form && form.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}

{#if data.operators.length > 8}
	<input class="search" type="search" placeholder="Betreiber suchen" bind:value={filter} aria-label="Betreiber suchen" />
{/if}

{#if data.operators.length === 0}
	<div class="card empty">Noch keine Fahrten mit Betreiberangabe.</div>
{:else}
	<ul class="card list">
		{#each shown as o (o.name)}
			<li>
				<div class="top">
					<span class="ico">
						{#key bust}<OperatorIcon name={o.name} size={20} />{/key}
					</span>
					<span class="txt">
						<strong>{o.name}</strong>
						<small>
							{o.trips} {o.trips === 1 ? 'Fahrt' : 'Fahrten'}, zuletzt {day(o.last)} ·
							{#if o.domain}{o.domain} ({SOURCE[o.source ?? ''] ?? ''}){:else if o.source === 'sammeladresse'}{SOURCE.sammeladresse} ({o.learned}){:else}keine Website bekannt{/if}
						</small>
					</span>
					<button class="btn small" type="button" onclick={() => (open = open === o.name ? null : o.name)} aria-expanded={open === o.name}>
						{open === o.name ? 'Schließen' : 'Ändern'}
					</button>
				</div>
				{#if open === o.name}
					<form method="POST" action="?/website" class="edit" use:enhance={keep}>
						<input type="hidden" name="name" value={o.name} />
						<label>
							<span>Website</span>
							<input name="website" value={o.source === 'eigene' ? o.domain : ''} placeholder={o.domain ?? 'z. B. betreiber.de'} inputmode="url" autocomplete="off" />
						</label>
						<div class="btns">
							<button class="btn primary" type="submit">Speichern</button>
							{#if o.source === 'eigene'}<button class="btn" type="submit" formaction="?/entfernen">Eigene Angabe entfernen</button>{/if}
							{#if o.domain}<button class="btn" type="submit" formaction="?/neuLaden">Icon neu laden</button>{/if}
						</div>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.head h1 {
		font-size: 22px;
	}
	.iconbtn {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: var(--radius-sm);
		color: var(--fg);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.hint {
		margin: 0;
		font-size: 13px;
		color: var(--fg2);
	}
	code {
		font-size: 12px;
	}
	.search,
	.edit input {
		height: 40px;
		padding: 0 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
		min-width: 0;
	}
	.empty {
		padding: 14px;
		color: var(--fg2);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 4px 0;
	}
	li {
		padding: 10px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li + li {
		border-top: 1px solid var(--stroke);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.ico {
		width: 24px;
		height: 24px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 5px;
		background: var(--subtle);
	}
	.txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.txt strong {
		font-size: 14px;
		font-weight: 600;
		overflow-wrap: break-word;
	}
	.txt small {
		font-size: 12px;
		color: var(--fg2);
		overflow-wrap: anywhere;
	}
	.small {
		flex: none;
	}
	.edit {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.edit label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
