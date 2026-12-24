<script lang="ts">
	import { page } from '$app/state';
	import RouteMap, { type MapLine } from '#lib/components/RouteMap.svelte';
	import { decodePolyline } from '#lib/polyline.ts';
	import { dayLabel, km, lineStyle } from '#lib/lines.ts';

	let { data } = $props();

	const link = (jahr: string) => {
		const q = new URLSearchParams(page.url.search);
		q.set('jahr', jahr);
		return `?${q}`;
	};

	const lines = $derived<MapLine[]>(
		data.trips.map((t) => ({
			points: t.geometry ? decodePolyline(t.geometry) : t.straight!,
			color: lineStyle(t.line, t.category, data.lineColors).bg,
			dashed: !t.geometry,
			weight: 4,
			popup: { title: `${t.line}: ${t.from} → ${t.to}`, sub: `${dayLabel(t.dep)}${t.km ? ` · ${km(t.km)}` : ''}`, href: `/fahrten/${t.id}` }
		}))
	);
	const totalKm = $derived(data.trips.reduce((s, t) => s + t.km, 0));
</script>

<svelte:head><title>Karte – TrainTracking</title></svelte:head>

<h1>Karte</h1>

{#if data.years.length}
	<nav class="years" aria-label="Jahr">
		{#each data.years as y (y)}
			<a href={link(String(y))} class:active={data.year === y} data-sveltekit-replacestate>{y}</a>
		{/each}
		{#if data.years.length > 1}
			<a href={link('alle')} class:active={data.year === null} data-sveltekit-replacestate>Alle</a>
		{/if}
	</nav>
{/if}

{#if data.trips.length}
	<RouteMap {lines} height="min(62vh, 560px)" fitKey={String(data.year)} />
	<p class="info">
		{data.trips.length} {data.trips.length === 1 ? 'Fahrt' : 'Fahrten'} · {km(Math.round(totalKm))}. Strecke antippen für Details.
		{#if data.trips.some((t) => !t.geometry)}Gestrichelt: Streckenverlauf nicht mehr verfügbar, Luftlinie.{/if}
		{#if data.missing}{data.missing} {data.missing === 1 ? 'Fahrt hat' : 'Fahrten haben'} keine Koordinaten (z. B. von Hand eingetragen) und {data.missing === 1 ? 'fehlt' : 'fehlen'} auf der Karte.{/if}
	</p>
{:else}
	<div class="card empty">
		<strong>Noch nichts auf der Karte{data.year ? ` für ${data.year}` : ''}</strong>
		<span>Sobald du Fahrten gespeichert hast, erscheinen ihre Strecken hier.</span>
	</div>
{/if}

<style>
	.years {
		display: flex;
		gap: 6px;
		overflow-x: auto;
	}
	.years a {
		height: 32px;
		padding: 0 12px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg2);
		text-decoration: none;
		font-size: 14px;
		display: inline-flex;
		align-items: center;
		flex: none;
	}
	.years a.active {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.info {
		margin: -6px 0 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.empty {
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.empty span {
		color: var(--fg2);
		font-size: 14px;
	}
</style>
