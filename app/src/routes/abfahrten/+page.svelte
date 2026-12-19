<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import StarButton from '#lib/components/StarButton.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import { toggleFavorite } from '#lib/stops.ts';

	let { data } = $props();

	const CATEGORIES = [
		{ id: 'fern', label: 'Fernverkehr', color: '#1F3B73' },
		{ id: 'regio', label: 'Regional', color: '#B3261E' },
		{ id: 'sbahn', label: 'S-Bahn', color: '#2E7D4F' },
		{ id: 'ubahn', label: 'U-Bahn/Tram', color: '#9C4A00' },
		{ id: 'bus', label: 'Bus', color: '#7B3FA0' },
		{ id: 'sonst', label: 'Sonstige', color: '#5A6270' }
	] as const;
	const colorOf = (c: string) => CATEGORIES.find((x) => x.id === c)?.color ?? '#5A6270';

	const time = (iso: string) =>
		new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

	let filter = $state<string>('alle');
	const present = $derived(CATEGORIES.filter((c) => data.departures.some((d) => d.category === c.id)));
	const shown = $derived(filter === 'alle' ? data.departures : data.departures.filter((d) => d.category === filter));
	// Transitous liefert immer mindestens 10 Abfahrten, nachts also auch spätere. Die kommen unter „Später“.
	const hourEnd = $derived(Date.parse(data.fetchedAt) + 60 * 60 * 1000);
	const soon = $derived(shown.filter((d) => Date.parse(d.scheduled) <= hourEnd));
	const later = $derived(shown.filter((d) => Date.parse(d.scheduled) > hourEnd));
	const trackLabel = (d: { track: string | null; category: string }) =>
		d.category === 'bus' || d.category === 'ubahn' ? (/^\d/.test(d.track ?? '') ? `Steig ${d.track}` : d.track) : `Gl. ${d.track}`;

	// svelte-ignore state_referenced_locally
	let favorite = $state(data.stop.favorite);
	async function star() {
		favorite = await toggleFavorite({ ...data.stop, favorite });
	}

	let refreshing = $state(false);
	async function refresh() {
		refreshing = true;
		await invalidateAll();
		refreshing = false;
	}

	// Jede Minute aktualisieren, solange die Seite sichtbar ist.
	onMount(() => {
		const t = setInterval(() => {
			if (document.visibilityState === 'visible') refresh();
		}, 60_000);
		return () => clearInterval(t);
	});
</script>

<svelte:head><title>{data.stop.name} – Abfahrten</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<div class="title">
		<h1>{data.stop.name}</h1>
		<span class="sub">Stand {time(data.fetchedAt)}</span>
	</div>
	<StarButton active={favorite} label={data.stop.name} onclick={star} />
</div>

{#if present.length > 1}
	<div class="tabs" role="tablist" aria-label="Verkehrsmittel">
		<button role="tab" aria-selected={filter === 'alle'} class:active={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle<i></i></button>
		{#each present as c (c.id)}
			<button role="tab" aria-selected={filter === c.id} class:active={filter === c.id} onclick={() => (filter = c.id)}>{c.label}<i></i></button>
		{/each}
	</div>
{/if}

{#if data.error}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{data.error}</span></div>
{:else if shown.length === 0}
	<p class="muted">In der nächsten Stunde fahren hier keine Verbindungen ab.</p>
{:else}
	{#if soon.length}
		<h2 class="section">Nächste Stunde</h2>
		{@render rows(soon)}
	{:else}
		<p class="muted">In der nächsten Stunde fährt hier nichts ab.</p>
	{/if}
	{#if later.length}
		<h2 class="section">Später</h2>
		{@render rows(later)}
	{/if}
	<p class="muted small">Einchecken folgt im nächsten Schritt.</p>
{/if}

{#snippet rows(list: typeof shown)}
	<ul class="card list">
		{#each list as d (d.tripId + d.scheduled)}
			<li class:cancelled={d.cancelled}>
				<div class="time">
					<span class="t">{time(d.scheduled)}</span>
					{#if d.cancelled}
						<span class="delay bad">Ausfall</span>
					{:else if d.delayMin === null}
						<span class="delay none">Plan</span>
					{:else if d.delayMin > 0}
						<span class="delay late">{time(d.actual)} (+{d.delayMin})</span>
					{:else}
						<span class="delay ok">pünktl.</span>
					{/if}
				</div>
				<span class="badge" style="background:{colorOf(d.category)}">{d.line}</span>
				<div class="text">
					<span class="dir">{d.direction}</span>
					<span class="info">{[d.number, d.agency].filter(Boolean).join(' · ')}</span>
				</div>
				{#if d.track}
					<span class="track" class:changed={d.trackChanged} title={d.trackChanged ? 'Gleiswechsel' : undefined}>{trackLabel(d)}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<button class="btn refresh" type="button" onclick={refresh} disabled={refreshing}>{refreshing ? 'Aktualisiere …' : 'Aktualisieren'}</button>

<Attribution />

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.iconbtn {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: 6px;
		color: var(--fg);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title h1 {
		font-size: 24px;
		overflow-wrap: anywhere;
	}
	.sub {
		font-size: 12px;
		color: var(--fg2);
	}
	.tabs {
		display: flex;
		gap: 4px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs button {
		flex: none;
		height: 44px;
		padding: 0 12px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--fg2);
		font: inherit;
		font-size: 14px;
		cursor: pointer;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
	}
	.tabs button.active {
		color: var(--fg);
		font-weight: 600;
	}
	.tabs i {
		width: 16px;
		height: 3px;
		border-radius: 2px;
	}
	.tabs button.active i {
		background: var(--accent);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 4px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		min-height: 44px;
		border-radius: 6px;
	}
	.time {
		width: 74px;
		flex: none;
		display: flex;
		flex-direction: column;
	}
	.t {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.delay {
		font-size: 12px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}
	.delay.ok {
		color: var(--success);
	}
	.delay.late {
		color: var(--caution);
	}
	.delay.bad {
		color: var(--critical);
	}
	.delay.none {
		color: var(--fg2);
		font-weight: 400;
	}
	.badge {
		flex: none;
		min-width: 54px;
		max-width: 92px;
		height: 22px;
		padding: 0 6px;
		border-radius: 4px;
		color: #fff;
		font-size: 12px;
		font-weight: 600;
		display: flex;
		align-items: center;
		justify-content: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.dir {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.info {
		font-size: 12px;
		color: var(--fg2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.track {
		flex: none;
		font-size: 12px;
		color: var(--fg2);
	}
	.track.changed {
		color: var(--caution);
		font-weight: 600;
	}
	.cancelled .t,
	.cancelled .dir {
		text-decoration: line-through;
		color: var(--fg2);
	}
	.section {
		font-size: 14px;
		font-weight: 600;
		margin: 4px 0 -4px;
	}
	.muted {
		color: var(--fg2);
		font-size: 14px;
		margin: 0;
	}
	.small {
		font-size: 12px;
		text-align: center;
	}
	.refresh {
		align-self: center;
	}
</style>
