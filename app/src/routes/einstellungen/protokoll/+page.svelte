<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';

	let { data } = $props();

	type Filter = 'alle' | 'warn' | 'error';
	let filter = $state<Filter>('alle');
	let query = $state('');
	let auto = $state(true);
	let limit = $state(200);

	const timeFmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' });
	const dayFmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' });
	const sinceFmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
	const SOURCES: Record<string, string> = {
		echtzeit: 'Echtzeit', checkin: 'Check-in', push: 'Benachrichtigung', benachrichtigung: 'Benachrichtigung', sicherung: 'Sicherung',
		transitous: 'Fahrplan', karte: 'Karte', auth: 'Anmeldung', passkey: 'Passkey', db: 'Datenbank', fehler: 'Fehler', csrf: 'Sicherheit', app: 'App'
	};

	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return data.entries.filter(
			(e) => (filter === 'alle' || (filter === 'warn' ? e.level !== 'info' : e.level === 'error')) && (!q || e.msg.toLowerCase().includes(q) || e.source.includes(q))
		);
	});
	// Tagesüberschriften, wenn das Protokoll über Mitternacht reicht
	const dayOf = (t: number) => dayFmt.format(new Date(t));

	onMount(() => {
		const iv = setInterval(() => {
			if (auto && document.visibilityState === 'visible') void invalidateAll();
		}, 5000);
		return () => clearInterval(iv);
	});
</script>

<svelte:head><title>Protokoll – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/einstellungen" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Protokoll</h1>
	<a class="iconbtn dl" href="/einstellungen/protokoll/download" download data-sveltekit-reload aria-label="Protokoll als Textdatei herunterladen" title="Herunterladen">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /></svg>
	</a>
</div>

<div class="tabs" role="tablist" aria-label="Filter">
	<button role="tab" aria-selected={filter === 'alle'} class:active={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle</button>
	<button role="tab" aria-selected={filter === 'warn'} class:active={filter === 'warn'} onclick={() => (filter = 'warn')}>Warnungen <span class="cnt">{data.counts.warn + data.counts.error}</span></button>
	<button role="tab" aria-selected={filter === 'error'} class:active={filter === 'error'} onclick={() => (filter = 'error')}>Fehler <span class="cnt">{data.counts.error}</span></button>
</div>

<div class="tools">
	<input type="search" placeholder="Suchen, z. B. RE5 oder Gleis" bind:value={query} aria-label="Protokoll durchsuchen" />
	<label class="auto"><input type="checkbox" bind:checked={auto} /> live</label>
</div>

{#if shown.length === 0}
	<div class="card empty">{data.entries.length ? 'Keine passenden Einträge.' : 'Noch keine Einträge seit dem Start.'}</div>
{:else}
	<ul class="card log" aria-live={auto ? 'polite' : 'off'}>
		{#each shown.slice(0, limit) as e, i (e.id)}
			{#if i === 0 || dayOf(e.t) !== dayOf(shown[i - 1].t)}<li class="day">{dayOf(e.t)}</li>{/if}
			<li class="entry {e.level}">
				<span class="dot" aria-label={e.level === 'error' ? 'Fehler' : e.level === 'warn' ? 'Warnung' : 'Info'}></span>
				<div class="txt">
					{#if e.msg.length > 220 || e.msg.includes('\n')}
						<details><summary>{e.msg.split('\n')[0].slice(0, 200)}{e.msg.split('\n')[0].length > 200 ? ' …' : ''}</summary><pre>{e.msg}</pre></details>
					{:else}
						<span class="msg">{e.msg}</span>
					{/if}
					<span class="meta">{timeFmt.format(new Date(e.t))} · {SOURCES[e.source] ?? e.source}</span>
				</div>
			</li>
		{/each}
	</ul>
	{#if shown.length > limit}
		<button class="btn more" type="button" onclick={() => (limit += 300)}>Ältere anzeigen ({shown.length - limit} weitere)</button>
	{/if}
{/if}

<p class="hint">
	Einträge seit dem letzten Start der App ({sinceFmt.format(new Date(data.startedAt))}), höchstens die letzten 2.000.
	Das vollständige Protokoll zeigt auf dem Server <code>docker compose logs traintracking</code>.
</p>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.head h1 {
		font-size: 22px;
		flex: 1;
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
	.dl {
		color: var(--accent);
	}
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--stroke);
	}
	.tabs button {
		all: unset;
		cursor: pointer;
		padding: 10px 12px;
		min-height: 24px;
		font-size: 14px;
		color: var(--fg2);
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
	}
	.tabs button.active {
		color: var(--fg);
		font-weight: 600;
		border-bottom-color: var(--accent);
	}
	.tabs button:focus-visible {
		outline: 2px solid var(--accent);
	}
	.cnt {
		font-size: 12px;
		color: var(--fg2);
		font-weight: 400;
	}
	.tools {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.tools input[type='search'] {
		flex: 1;
		height: 40px;
		padding: 0 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
		min-width: 0;
	}
	.auto {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
		min-height: 44px;
	}
	.empty {
		padding: 14px;
		color: var(--fg2);
	}
	.log {
		list-style: none;
		margin: 0;
		padding: 4px 0;
	}
	.day {
		padding: 8px 14px 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--fg2);
	}
	.entry {
		display: flex;
		gap: 10px;
		padding: 8px 14px;
		align-items: flex-start;
	}
	.entry + .entry {
		border-top: 1px solid var(--stroke);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		margin-top: 6px;
		flex: none;
		background: var(--accent);
	}
	.warn .dot {
		background: var(--caution);
	}
	.error .dot {
		background: var(--critical);
	}
	.txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.msg,
	summary,
	pre {
		font-family: ui-monospace, 'Cascadia Mono', 'Segoe UI Mono', Menlo, Consolas, monospace;
		font-size: 13px;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.error .msg,
	.error summary {
		color: var(--critical);
	}
	summary {
		cursor: pointer;
	}
	pre {
		margin: 6px 0 0;
		padding: 8px;
		border-radius: var(--radius-sm);
		background: var(--subtle);
		max-height: 320px;
		overflow: auto;
	}
	.meta {
		font-size: 12px;
		color: var(--fg2);
	}
	.more {
		align-self: flex-start;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--fg2);
	}
	code {
		font-size: 12px;
	}
</style>
