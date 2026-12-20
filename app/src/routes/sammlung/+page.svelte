<script lang="ts">
	import RouteMap, { type MapMarker } from '#lib/components/RouteMap.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { CATEGORIES } from '#lib/lines.ts';

	let { data } = $props();

	let onlyRail = $state(true);
	const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' }) : '');
	const visitsLabel = (n: number) => (n === 1 ? '1 Besuch' : `${n} Besuche`);

	const markers = $derived<MapMarker[]>(
		data.stations
			.filter((s) => !onlyRail || s.rail)
			.map((s) => ({
				at: [s.lat, s.lon] as [number, number],
				kind: 'station' as const,
				color: s.rail ? '#005fb8' : '#7B3FA0',
				popup: { title: s.name, sub: [visitsLabel(s.visits), `zuerst am ${day(s.first)}`, s.region].filter(Boolean).join(' · ') }
			}))
	);

	const earned = $derived(data.badges.filter((b) => b.level > 0).length);
	const visitedStates = $derived(data.states.filter((s) => s.count > 0).length);
	let showAllLines = $state(false);
	const shownLines = $derived(showAllLines ? data.lines : data.lines.slice(0, 12));
	const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
	const catCounts = $derived(
		CATEGORIES.map((c) => ({ ...c, n: data.lines.filter((l) => l.category === c.id).length })).filter((c) => c.n > 0)
	);
</script>

<svelte:head><title>Sammlung – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten?ansicht=statistik" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Sammlung</h1>
</div>

<div class="tiles">
	<div class="card tile"><strong>{data.railStations}</strong><span>{data.railStations === 1 ? 'Bahnhof' : 'Bahnhöfe'}</span></div>
	<div class="card tile"><strong>{visitedStates}<small>/16</small></strong><span>Bundesländer</span></div>
	<div class="card tile"><strong>{data.countries.length}</strong><span>{data.countries.length === 1 ? 'Staat' : 'Staaten'}</span></div>
	<div class="card tile"><strong>{data.lines.length}</strong><span>{data.lines.length === 1 ? 'Linie' : 'Linien'}</span></div>
</div>

<section>
	<div class="sec-head">
		<h2 class="section-title">Besuchte Bahnhöfe</h2>
		<label class="toggle"><input type="checkbox" bind:checked={onlyRail} /> nur Bahn</label>
	</div>
	{#if markers.length}
		<RouteMap {markers} height={340} fitKey={onlyRail ? 'bahn' : 'alle'} />
		<p class="hint">
			<span class="dot rail"></span> Bahnhöfe ({data.railStations})
			{#if !onlyRail}<span class="dot other"></span> Bus-, Tram- und U-Bahn-Halte ({data.allStops - data.railStations}){/if}
			· Tippe auf einen Punkt für Details.
		</p>
		<Attribution />
	{:else}
		<div class="card empty">Noch keine Bahnhöfe. Nach der ersten Fahrt erscheinen sie hier.</div>
	{/if}
</section>

<section>
	<h2 class="section-title">Abzeichen <span class="cnt">{earned} von {data.badges.length}</span></h2>
	<div class="badges">
		{#each data.badges as b (b.id)}
			<div class="card badge" class:locked={b.level === 0}>
				<span class="icon" aria-hidden="true">{b.icon}</span>
				<div class="btext">
					<strong>{b.title}</strong>
					<span>{b.desc}</span>
					{#if b.levels > 1}
						<span class="stars" aria-label="Stufe {b.level} von {b.levels}">{'●'.repeat(b.level)}{'○'.repeat(b.levels - b.level)}</span>
					{/if}
					{#if b.progress}
						<span class="prog" role="progressbar" aria-valuemin="0" aria-valuemax={b.progress.next} aria-valuenow={b.progress.value}>
							<span style="width:{Math.min(100, (b.progress.value / b.progress.next) * 100)}%"></span>
						</span>
						<small>{b.progress.value.toLocaleString('de-DE')} / {b.progress.next.toLocaleString('de-DE')}</small>
					{:else if b.achievedAt}
						<small>erreicht am {day(b.achievedAt)}</small>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</section>

<section>
	<h2 class="section-title">Bundesländer <span class="cnt">{visitedStates} von 16</span></h2>
	<div class="card list">
		{#each data.states as s (s.code)}
			<div class="lrow" class:missing={!s.count}>
				<span>{s.name}</span>
				<span class="meta">{s.count ? `${s.count} ${s.count === 1 ? 'Halt' : 'Halte'} · seit ${day(s.first)}` : 'noch nicht'}</span>
			</div>
		{/each}
	</div>
</section>

{#if data.countries.length}
	<section>
		<h2 class="section-title">Staaten</h2>
		<div class="card list">
			{#each data.countries as c (c.code)}
				<div class="lrow"><span>{c.name}</span><span class="meta">{c.count} {c.count === 1 ? 'Halt' : 'Halte'} · seit {day(c.first)}</span></div>
			{/each}
		</div>
	</section>
{/if}

{#if data.lines.length}
	<section>
		<h2 class="section-title">Linien <span class="cnt">{catCounts.map((c) => `${c.n} ${c.label}`).join(' · ')}</span></h2>
		<div class="card list">
			{#each shownLines as l (l.category + l.line)}
				<div class="lrow">
					<span class="lname"><LineBadge line={l.line} category={l.category} /> <span class="meta">{catLabel(l.category)}</span></span>
					<span class="meta">{l.count}×</span>
				</div>
			{/each}
		</div>
		{#if data.lines.length > 12}
			<button class="btn more" type="button" onclick={() => (showAllLines = !showAllLines)}>{showAllLines ? 'Weniger anzeigen' : `Alle ${data.lines.length} Linien anzeigen`}</button>
		{/if}
	</section>
{/if}

<p class="hint">Grenzen der Bundesländer und Staaten: Natural Earth (gemeinfrei). Halte direkt an einer Grenze können vereinzelt dem Nachbarn zugeordnet sein.</p>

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
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}
	.tile {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
	}
	.tile strong {
		font-size: 26px;
		font-variant-numeric: tabular-nums;
	}
	.tile small {
		font-size: 15px;
		color: var(--fg2);
		font-weight: 400;
	}
	.tile span {
		color: var(--fg2);
		font-size: 13px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.sec-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.toggle {
		display: flex;
		gap: 6px;
		align-items: center;
		font-size: 14px;
		min-height: 44px;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--fg2);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 6px;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		display: inline-block;
	}
	.dot.rail {
		background: #005fb8;
	}
	.dot.other {
		background: #7b3fa0;
	}
	.cnt {
		color: var(--fg2);
		font-weight: 400;
	}
	.empty {
		padding: 14px;
		color: var(--fg2);
	}
	.badges {
		display: grid;
		grid-template-columns: 1fr;
		gap: 8px;
	}
	@media (min-width: 520px) {
		.badges {
			grid-template-columns: 1fr 1fr;
		}
	}
	.badge {
		padding: 12px 14px;
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	.icon {
		font-size: 28px;
		line-height: 1;
		width: 40px;
		height: 40px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: var(--subtle);
	}
	.locked .icon {
		filter: grayscale(1);
		opacity: 0.45;
	}
	.locked strong {
		color: var(--fg2);
	}
	.btext {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.btext span,
	.btext small {
		font-size: 13px;
		color: var(--fg2);
	}
	.stars {
		letter-spacing: 2px;
		color: var(--accent) !important;
		font-size: 11px !important;
	}
	.prog {
		height: 4px;
		border-radius: 2px;
		background: var(--subtle);
		overflow: hidden;
		margin-top: 4px;
	}
	.prog span {
		display: block;
		height: 100%;
		background: var(--accent);
		border-radius: 2px;
	}
	.list {
		padding: 4px 0;
	}
	.lrow {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 14px;
		font-size: 14px;
		align-items: center;
	}
	.lrow + .lrow {
		border-top: 1px solid var(--stroke);
	}
	.missing span:first-child {
		color: var(--fg2);
	}
	.meta {
		color: var(--fg2);
		font-size: 13px;
		text-align: right;
	}
	.lname {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.more {
		align-self: flex-start;
	}
</style>
