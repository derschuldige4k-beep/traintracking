<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import StarButton from '#lib/components/StarButton.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import { toggleFavorite, tripUrl } from '#lib/stops.ts';
	import { CATEGORIES, hm as time, trackLabel as trackText } from '#lib/lines.ts';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';
	import TimeCell from '#lib/components/TimeCell.svelte';
	import { berlinToIso, isoToBerlin } from '#lib/berlin.ts';

	let { data } = $props();

	let filter = $state<string>('alle');
	const present = $derived(CATEGORIES.filter((c) => data.departures.some((d) => d.category === c.id)));
	const shown = $derived(filter === 'alle' ? data.departures : data.departures.filter((d) => d.category === filter));
	// Abschnitte: bereits abgefahren · bis Ende des Zeitraums · später (Transitous liefert nachts mindestens 10).
	// Bezugszeit: gewählter Zeitpunkt oder jetzt. Nur im Jetzt-Modus werden abgefahrene Züge ausgegraut.
	const live = $derived(!data.range.at);
	const now = $derived(data.range.at ? Date.parse(data.range.at) : Date.parse(data.fetchedAt));
	const end = $derived(Date.parse(data.range.to));
	const leaves = (d: (typeof shown)[number]) => Date.parse(d.cancelled || d.delayMin === null ? d.scheduled : d.actual);
	const past = $derived(shown.filter((d) => leaves(d) < now));
	const soon = $derived(shown.filter((d) => leaves(d) >= now && Date.parse(d.scheduled) <= end));
	const later = $derived(shown.filter((d) => leaves(d) >= now && Date.parse(d.scheduled) > end));

	// „Früher“/„Später“: Zeitraum um 30 Minuten erweitern, Scrollposition behalten.
	let loading = $state<'' | 'frueher' | 'spaeter'>('');
	async function extend(dir: 'frueher' | 'spaeter') {
		const q = new URLSearchParams(page.url.search);
		const step = 30 * 60 * 1000;
		q.set('von', new Date(Date.parse(data.range.from) - (dir === 'frueher' ? step : 0)).toISOString());
		q.set('bis', new Date(end + (dir === 'spaeter' ? step : 0)).toISOString());
		loading = dir;
		await goto(`?${q}`, { reset: false, replace: true });
		loading = '';
	}

	// Beim Öffnen zu „jetzt“ springen, abgefahrene Züge liegen darüber.
	// afterNavigate statt onMount: SvelteKit setzt die Scrollposition nach dem Seitenwechsel sonst wieder nach oben.
	let nowMark = $state<HTMLElement>();
	let topH = $state(0);
	const toNow = (smooth = false) => {
		if (!nowMark) return;
		const top = nowMark.getBoundingClientRect().top + scrollY - topH - 8;
		scrollTo({ top: Math.max(0, top), behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
	};
	afterNavigate(({ type }) => {
		// „Früher“/„Später“ (eigener Zeitraum) behalten die Position
		if (data.range.custom && type === 'goto') return;
		if (past.length) requestAnimationFrame(() => toNow());
	});

	// Schwebender „Jetzt“-Knopf: erscheint, sobald die Markierung „Ab jetzt“ aus dem Bild ist
	let markPos = $state<'sichtbar' | 'oben' | 'unten'>('sichtbar');
	$effect(() => {
		if (!nowMark) return;
		const io = new IntersectionObserver(
			([e]) => (markPos = e.isIntersecting ? 'sichtbar' : e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + topH ? 'oben' : 'unten'),
			{ rootMargin: `-${topH}px 0px -96px 0px` }
		);
		io.observe(nowMark);
		return () => io.disconnect();
	});

	// Zeitauswahl
	let pickOpen = $state(false);
	// svelte-ignore state_referenced_locally
	let pick = $state(isoToBerlin(data.range.at ?? data.fetchedAt));
	async function showAt(iso: string | null) {
		const q = new URLSearchParams(page.url.search);
		for (const k of ['von', 'bis', 'um']) q.delete(k);
		if (iso) q.set('um', iso);
		loading = 'frueher';
		await goto(`?${q}`, { replace: true });
		loading = '';
		pickOpen = false;
		toNow();
	}
	const trackLabel = (d: { track: string | null; category: string }) => trackText(d.track, d.category);
	const planSuffix = $derived(/^\d+$/.test(page.url.searchParams.get('plan') ?? '') ? `&plan=${page.url.searchParams.get('plan')}` : '');

	// svelte-ignore state_referenced_locally
	let favorite = $state(data.stop.favorite);
	async function star() {
		favorite = await toggleFavorite({ ...data.stop, id: data.stop.favId, favorite });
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

<div class="top" bind:clientHeight={topH}>
<div class="head">
	<a class="iconbtn" href="/" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<div class="title">
		<h1>{data.stop.name}</h1>
		<span class="sub">{data.range.at ? `Abfahrten um ${new Date(data.range.at).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })}` : `Stand ${time(data.fetchedAt)}`}</span>
	</div>
	<button class="iconbtn" type="button" aria-label="Zeitpunkt wählen" aria-expanded={pickOpen} class:on={pickOpen || !!data.range.at} onclick={() => (pickOpen = !pickOpen)}>
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
	</button>
	<StarButton active={favorite} label={data.stop.name} onclick={star} />
</div>
{#if pickOpen}
	<form class="pick" onsubmit={(e) => { e.preventDefault(); const iso = berlinToIso(pick); if (iso) showAt(iso); }}>
		<label class="sr-only" for="pick">Zeitpunkt</label>
		<input id="pick" type="datetime-local" bind:value={pick} required />
		<button class="btn primary" type="submit">Anzeigen</button>
		<button class="btn" type="button" onclick={() => showAt(null)}>Jetzt</button>
	</form>
{/if}

{#if present.length > 1}
	<div class="tabs" role="tablist" aria-label="Verkehrsmittel">
		<button role="tab" aria-selected={filter === 'alle'} class:active={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle<i></i></button>
		{#each present as c (c.id)}
			<button role="tab" aria-selected={filter === c.id} class:active={filter === c.id} onclick={() => (filter = c.id)}>{c.label}<i></i></button>
		{/each}
	</div>
{/if}
</div>

{#if data.error}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{data.error}</span></div>
{:else}
	<button class="btn more" type="button" onclick={() => extend('frueher')} disabled={!!loading}>
		{loading === 'frueher' ? 'Lade …' : `Früher (ab ${time(new Date(Date.parse(data.range.from) - 30 * 60 * 1000).toISOString())})`}
	</button>

	{#if past.length}
		<h2 class="section">{live ? 'Abgefahren' : `Vor ${time(data.range.at)}`}</h2>
		<div class:past={live}>{@render rows(past)}</div>
	{/if}

	<h2 class="section now" bind:this={nowMark}>{live ? 'Ab jetzt' : `Ab ${time(data.range.at)}`} <span>bis {time(data.range.to)}</span></h2>
	{#if soon.length}
		{@render rows(soon)}
	{:else}
		<p class="muted">Bis {time(data.range.to)} fährt hier nichts {live ? 'mehr ' : ''}ab.</p>
	{/if}

	{#if later.length}
		<h2 class="section">Später</h2>
		{@render rows(later)}
	{/if}

	<button class="btn more" type="button" onclick={() => extend('spaeter')} disabled={!!loading}>
		{loading === 'spaeter' ? 'Lade …' : `Später (bis ${time(new Date(end + 30 * 60 * 1000).toISOString())})`}
	</button>
	<p class="muted small">Zum Einchecken eine Abfahrt antippen.</p>

	{#if markPos !== 'sichtbar'}
		<button class="jump" type="button" onclick={() => toNow(true)} aria-label={live ? 'Zu den Abfahrten ab jetzt springen' : `Zu den Abfahrten ab ${time(data.range.at)} springen`}>
			<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				{#if markPos === 'oben'}<path d="M12 19V5m-6 6 6-6 6 6" />{:else}<path d="M12 5v14m-6-6 6 6 6-6" />{/if}
			</svg>
			{live ? 'Jetzt' : time(data.range.at)}
		</button>
	{/if}
{/if}

{#snippet rows(list: typeof shown)}
	<ul class="card list">
		{#each list as d (d.tripId + d.scheduled)}
			<li>
				{#snippet inner()}
					<TimeCell scheduled={d.scheduled} actual={d.delayMin === null ? null : d.actual} cancelled={d.cancelled} />
					<LineBadge line={d.line} category={d.category} />
					<div class="text">
						<span class="dir" class:struck={d.cancelled}>{d.direction}</span>
						<span class="info"><OperatorIcon name={d.agency} />{[d.number, d.agency].filter(Boolean).join(' · ')}</span>
					</div>
					{#if d.track}
						<span class="track" class:changed={d.trackChanged} title={d.trackChanged ? 'Gleiswechsel' : undefined}>{trackLabel(d)}</span>
					{/if}
				{/snippet}
				{#if d.cancelled}
					<div class="row">{@render inner()}</div>
				{:else}
					<a class="row" href={tripUrl(d) + planSuffix}>{@render inner()}</a>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<button class="btn refresh" type="button" onclick={refresh} disabled={refreshing}>{refreshing ? 'Aktualisiere …' : 'Aktualisieren'}</button>

<Attribution />

<style>
	.top {
		position: sticky;
		top: 0;
		z-index: 5;
		margin: -18px -16px -10px;
		padding: 12px 16px 4px;
		background: var(--top-bg, var(--bg));
		backdrop-filter: var(--top-blur, none);
		-webkit-backdrop-filter: var(--top-blur, none);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.iconbtn.on {
		color: var(--accent);
	}
	.pick {
		display: flex;
		gap: 6px;
	}
	.pick input {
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
		color-scheme: light dark;
	}
	.pick .btn {
		height: 40px;
		padding: 0 12px;
	}
	.iconbtn {
		width: 44px;
		height: 44px;
		flex: none;
		border: 0;
		background: transparent;
		cursor: pointer;
		border-radius: var(--radius-sm);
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
		border-radius: var(--radius-sm);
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
		display: block;
	}
	.row {
		display: flex;
		color: inherit;
		text-decoration: none;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		min-height: 44px;
		border-radius: var(--radius-sm);
	}
	a.row:hover {
		background: var(--subtle);
	}
	.struck {
		text-decoration: line-through;
		color: var(--fg2);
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
	.section {
		font-size: 14px;
		font-weight: 600;
		margin: 4px 0 -4px;
		scroll-margin-top: 12px;
	}
	.section span {
		font-weight: 400;
		color: var(--fg2);
	}
	.past {
		opacity: 0.65;
	}
	.more {
		align-self: stretch;
		font-weight: 400;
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
	.jump {
		all: unset;
		box-sizing: border-box;
		position: fixed;
		right: max(16px, calc((100vw - 640px) / 2 + 16px));
		bottom: calc(96px + env(safe-area-inset-bottom));
		z-index: 20;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 18px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		font-size: 15px;
		cursor: pointer;
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
		animation: jump-in 0.18s ease-out;
	}
	.jump:focus-visible {
		outline: 2px solid var(--fg);
		outline-offset: 2px;
	}
	@keyframes jump-in {
		from {
			transform: translateY(8px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.jump {
			animation: none;
		}
	}
</style>
