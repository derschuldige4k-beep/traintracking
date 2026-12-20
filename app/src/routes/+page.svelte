<script lang="ts">
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { delayMin, hm, trackLabel } from '#lib/lines.ts';
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import StopIcon from '#lib/components/StopIcon.svelte';
	import StarButton from '#lib/components/StarButton.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import { departuresUrl, formatDistance, toggleFavorite, tripUrl, type StopItem } from '#lib/stops.ts';
	import type { Suggestion } from '#lib/server/suggestions.ts';

	let { data } = $props();

	// ---- Standort & Haltestellen in der Nähe ----
	let position = $state<{ lat: number; lon: number; accuracy: number } | null>(null);
	let nearby = $state<StopItem[]>([]);
	let nearbyState = $state<'idle' | 'locating' | 'loading' | 'done' | 'error'>('idle');
	let nearbyError = $state('');

	async function loadNearby() {
		if (!position) return;
		nearbyState = 'loading';
		const res = await fetch(`/api/haltestellen/naehe?lat=${position.lat}&lon=${position.lon}`);
		const body = await res.json().catch(() => ({}));
		if (!res.ok) {
			nearbyState = 'error';
			nearbyError = body.message ?? 'Haltestellen konnten nicht geladen werden.';
			return;
		}
		nearby = body;
		nearbyState = 'done';
	}

	function locate() {
		if (!('geolocation' in navigator)) {
			nearbyState = 'error';
			nearbyError = 'Dieser Browser kann den Standort nicht bestimmen.';
			return;
		}
		nearbyState = 'locating';
		navigator.geolocation.getCurrentPosition(
			(p) => {
				position = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) };
				loadNearby();
			},
			(err) => {
				nearbyState = 'error';
				nearbyError =
					err.code === err.PERMISSION_DENIED
						? 'Standortzugriff verweigert. Du kannst ihn in den Browser-Einstellungen für diese Seite erlauben.'
						: 'Standort konnte nicht bestimmt werden.';
			},
			{ enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
		);
	}

	// ---- Vorschläge (nachgeladen, damit die Startseite sofort erscheint) ----
	let suggestions = $state<Suggestion[]>([]);
	let suggState = $state<'idle' | 'loading' | 'done'>('idle');
	let suggWithPos = false;
	async function loadSuggestions() {
		if (data.active) return;
		const p = new URLSearchParams();
		if (position) {
			p.set('lat', String(position.lat));
			p.set('lon', String(position.lon));
			suggWithPos = true;
		}
		if (suggState === 'idle') suggState = 'loading';
		try {
			const res = await fetch(`/api/vorschlaege?${p}`);
			if (res.ok) suggestions = await res.json();
		} finally {
			suggState = 'done';
		}
	}
	// Sobald der Standort bekannt ist, Vorschläge einmal mit Standort neu berechnen
	$effect(() => {
		if (position && !suggWithPos && suggState === 'done') loadSuggestions();
	});
	const suggHref = (s: Suggestion) =>
		s.departure ? tripUrl(s.departure, s.to) : s.from.id ? departuresUrl({ id: s.from.id, name: s.from.name, lat: s.from.lat, lon: s.from.lon, kind: s.category === 'bus' ? 'bus' : 'zug' }) : null;
	const reasonText = (s: Suggestion) =>
		s.reason === 'ankunft' ? 'Weiter ab deinem letzten Ziel' : s.reason === 'standort' ? 'In deiner Nähe' : `${s.count}× um diese Zeit gefahren`;

	onMount(async () => {
		loadSuggestions();
		// Nur automatisch orten, wenn der Zugriff schon erlaubt ist – sonst erst auf Knopfdruck fragen.
		try {
			const perm = await navigator.permissions?.query({ name: 'geolocation' });
			if (perm?.state === 'granted') locate();
		} catch {
			/* Permissions-API nicht verfügbar */
		}
	});

	// ---- Suche ----
	let query = $state('');
	let results = $state<StopItem[]>([]);
	let searchState = $state<'idle' | 'loading' | 'done' | 'error'>('idle');
	let searchError = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let searchSeq = 0;

	function onInput() {
		clearTimeout(timer);
		if (query.trim().length < 2) {
			results = [];
			searchState = 'idle';
			return;
		}
		timer = setTimeout(runSearch, 300);
	}

	async function runSearch() {
		const seq = ++searchSeq;
		searchState = 'loading';
		const p = new URLSearchParams({ q: query.trim() });
		if (position) {
			p.set('lat', String(position.lat));
			p.set('lon', String(position.lon));
		}
		const res = await fetch(`/api/haltestellen/suche?${p}`);
		const body = await res.json().catch(() => ({}));
		if (seq !== searchSeq) return; // veraltete Antwort
		if (!res.ok) {
			searchState = 'error';
			searchError = body.message ?? 'Suche fehlgeschlagen.';
			return;
		}
		results = body;
		searchState = 'done';
	}

	// ---- Favoriten ----
	async function star(s: StopItem) {
		const now = await toggleFavorite(s);
		for (const list of [nearby, results, data.recent]) for (const x of list) if (x.id === s.id) x.favorite = now;
		await invalidateAll();
	}

	const searching = $derived(query.trim().length >= 2);
</script>

<svelte:head><title>Start – TrainTracking</title></svelte:head>

<header>
	<span class="brand">
		<span class="logo" aria-hidden="true">
			<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l-2-4M15 21l2-4" /></svg>
		</span>
		TrainTracking
	</span>
</header>

<h1>{data.greeting}, {data.user?.username}</h1>

{#if data.active}
	{@const a = data.active}
	<a class="card current" href="/unterwegs">
		<span class="cur-label">Unterwegs</span>
		<span class="cur-line"><LineBadge line={a.line} category={a.category} /><strong>{a.to ?? a.direction}</strong></span>
		<span class="cur-sub">
			{#if a.to}
				an {hm(a.arrActual ?? a.arrScheduled)}{#if delayMin(a.arrScheduled, a.arrActual)}{' '}<span class="late">(+{delayMin(a.arrScheduled, a.arrActual)})</span>{/if} · ab {a.from}
			{:else}
				ab {a.from} {hm(a.depActual ?? a.depScheduled)} · Ausstieg noch wählen
			{/if}
		</span>
		<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
	</a>
{:else}
	<div class="infobar" role="status">
		<span class="dot" aria-hidden="true">{data.flash || data.last ? '✓' : 'i'}</span>
		<div>
			{#if data.flash === 'verworfen'}
				<strong>Check-in verworfen</strong>
				<small>Die Fahrt wurde nicht gespeichert.</small>
			{:else if data.flash === 'gespeichert' || data.last}
				<strong>Fahrt gespeichert</strong>
				<small>{#if data.last}{data.last.line} nach {data.last.to}{data.last.auto ? ' · automatisch ausgecheckt' : ''}{:else}Ausgecheckt.{/if}</small>
			{:else}
				<strong>Nicht eingecheckt</strong>
				<small>Wähle eine Haltestelle, um Abfahrten zu sehen.</small>
			{/if}
		</div>
	</div>
{/if}

{#each data.newBadges as b (b.id)}
	<a class="card newbadge" href="/sammlung">
		<span class="bi" aria-hidden="true">{b.icon}</span>
		<span><small>Neues Abzeichen</small><strong>{b.title}</strong></span>
	</a>
{/each}

{#if data.claims.count > 0}
	<a class="infobar claimnote" href="/fahrten/entschaedigung">
		<span class="dot" aria-hidden="true">€</span>
		<div>
			<strong>{data.claims.count} {data.claims.count === 1 ? 'Fahrt' : 'Fahrten'}: Entschädigung möglich</strong>
			{#if data.claims.nextDeadline}<small>Nächste Frist: {new Date(data.claims.nextDeadline).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })}</small>{/if}
		</div>
	</a>
{/if}

{#if data.wrapped}
	<a class="card wrapped" href="/rueckblick/{data.wrapped}">
		<span class="w-kicker">Jahresrückblick</span>
		<strong>Dein Jahr {data.wrapped} ist da</strong>
		<span class="w-sub">Fahrten, Kilometer, Lieblingslinie und mehr</span>
	</a>
{/if}

<label class="search">
	<span class="sr-only">Haltestelle suchen</span>
	<input type="search" placeholder="Bahnhof oder Haltestelle suchen" bind:value={query} oninput={onInput} autocomplete="off" enterkeyhint="search" />
	<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
</label>

{#if searching}
	<section aria-live="polite">
		<h2 class="section-title">Suchergebnisse</h2>
		{#if searchState === 'loading' && results.length === 0}
			<p class="muted">Suche …</p>
		{:else if searchState === 'error'}
			<div class="infobar error" role="alert"><span class="dot">!</span><span>{searchError}</span></div>
		{:else if searchState === 'done' && results.length === 0}
			<p class="muted">Keine Haltestelle gefunden.</p>
		{:else}
			{@render stopList(results)}
		{/if}
	</section>
{:else}
	{#if data.plans.length > 0}
		<section>
			<h2 class="section-title">Geplant</h2>
			<div class="suggs">
				{#each data.plans as p (p.id)}
					<a class="card sugg planned" href="/geplant/{p.id}">
						<span class="sugg-top">
							<LineBadge line={p.line} category={p.category} />
							<span class="sugg-route">{p.from_name} → {p.to_name}</span>
						</span>
						<span class="sugg-sub">ab <strong>{hm(p.dep_scheduled)}</strong>{p.dep_track ? ` · Gl. ${p.dep_track}` : ''} · an {hm(p.arr_scheduled)}</span>
						<span class="sugg-why">{[p.label, p.reservation].filter(Boolean).join(' · ') || 'Aus deinem Ticket'} · {Date.parse(p.arr_scheduled) < Date.now() ? 'antippen zum Nachtragen' : 'antippen zum Einchecken'}</span>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	{#if !data.active && (suggState === 'loading' || suggestions.length > 0)}
		<section aria-live="polite">
			<h2 class="section-title">Vorschläge</h2>
			{#if suggState === 'loading'}
				<p class="muted">Suche passende Verbindungen …</p>
			{:else}
				<div class="suggs">
					{#each suggestions as s (s.from.name + s.to.name + s.line)}
						{@const href = suggHref(s)}
						{@const d = s.departure}
						<svelte:element this={href ? 'a' : 'div'} class="card sugg" {href}>
							<span class="sugg-top">
								<LineBadge line={d?.line ?? s.line} category={d?.category ?? s.category} />
								<span class="sugg-route">{s.from.name} → {s.to.name}</span>
							</span>
							<span class="sugg-sub">
								{#if d}
									ab <strong>{hm(d.scheduled)}</strong>{#if d.delayMin !== null && d.delayMin > 0}{' '}<span class="late">{hm(d.actual)} (+{d.delayMin})</span>{/if}{#if d.track}{` · ${trackLabel(d.track, d.category)}`}{/if}
								{:else}
									meist gegen {s.typical} · gerade keine passende Abfahrt
								{/if}
							</span>
							<span class="sugg-why">{reasonText(s)}</span>
						</svelte:element>
					{/each}
				</div>
			{/if}
		</section>
	{/if}

	{#if data.favorites.length > 0}
		<section>
			<h2 class="section-title">Favoriten</h2>
			<div class="favs">
				{#each data.favorites as f (f.id)}
					<a class="card fav" href={departuresUrl(f)}>
						<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
						<span class="fav-text">
							<span class="fav-name">{f.name}</span>
							<span class="fav-kind">{f.kind === 'zug' ? 'Bahnhof' : 'Haltestelle'}</span>
						</span>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	{#if data.recent.length > 0}
		<section>
			<h2 class="section-title">Zuletzt eingecheckt</h2>
			{@render stopList(data.recent)}
		</section>
	{/if}

	<section>
		<div class="section-head">
			<h2 class="section-title">In der Nähe</h2>
			{#if position}<span class="muted small">GPS ±{position.accuracy} m</span>{/if}
		</div>
		{#if nearbyState === 'idle'}
			<button class="btn locate" type="button" onclick={locate}>
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
				Standort verwenden
			</button>
		{:else if nearbyState === 'locating' || (nearbyState === 'loading' && nearby.length === 0)}
			<p class="muted">{nearbyState === 'locating' ? 'Bestimme Standort …' : 'Lade Haltestellen …'}</p>
		{:else if nearbyState === 'error'}
			<div class="infobar error" role="alert"><span class="dot">!</span><span>{nearbyError}</span></div>
			<button class="btn locate" type="button" onclick={locate}>Erneut versuchen</button>
		{:else if nearby.length === 0}
			<p class="muted">Keine Haltestellen im Umkreis von 1,5 km.</p>
		{:else}
			{@render stopList(nearby)}
		{/if}
	</section>
{/if}

<Attribution />

{#snippet stopList(list: StopItem[])}
	<ul class="card list">
		{#each list as s (s.id)}
			<li>
				<a href={departuresUrl(s)}>
					<StopIcon kind={s.kind} />
					<span class="text">
						<span class="name">{s.name}</span>
						{#if s.lines}<span class="sub">{s.lines}</span>{/if}
					</span>
					{#if s.distance !== undefined}<span class="dist">{formatDistance(s.distance)}</span>{/if}
				</a>
				<StarButton active={!!s.favorite} label={s.name} onclick={() => star(s)} />
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	.suggs {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.sugg {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 10px 14px;
		color: inherit;
		text-decoration: none;
	}
	.newbadge {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		color: inherit;
		text-decoration: none;
		animation: pop 0.5s ease-out;
	}
	.newbadge > span:last-child {
		display: flex;
		flex-direction: column;
	}
	.newbadge small {
		color: var(--accent);
		font-weight: 600;
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.bi {
		font-size: 28px;
		width: 44px;
		height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: var(--subtle);
	}
	@keyframes pop {
		0% {
			transform: scale(0.92);
			opacity: 0;
		}
		70% {
			transform: scale(1.02);
		}
		100% {
			transform: scale(1);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.newbadge {
			animation: none;
		}
	}
	.claimnote {
		color: inherit;
		text-decoration: none;
	}
	.wrapped {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 14px 16px;
		color: #ffffff;
		text-decoration: none;
		border: 0;
		background: linear-gradient(135deg, #1e3c72, #2a5298 55%, #8e2de2);
	}
	.wrapped strong {
		font-size: 18px;
	}
	.w-kicker {
		font-size: 12px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		opacity: 0.85;
	}
	.w-sub {
		font-size: 13px;
		opacity: 0.9;
	}
	.planned {
		border-left: 3px solid var(--accent);
	}
	a.sugg:hover {
		background: var(--subtle);
	}
	.sugg-top {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		min-width: 0;
	}
	.sugg-route {
		font-weight: 600;
		min-width: 0;
		overflow-wrap: break-word;
	}
	.sugg-sub {
		font-size: 14px;
		font-variant-numeric: tabular-nums;
	}
	.sugg-why {
		font-size: 12px;
		color: var(--fg2);
	}
	.current {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 12px 40px 12px 14px;
		color: inherit;
		text-decoration: none;
		border-left: 3px solid var(--accent);
	}
	.current:hover {
		background: var(--subtle);
	}
	.cur-label {
		font-size: 12px;
		font-weight: 600;
		color: var(--accent);
	}
	.cur-line {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.cur-line strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cur-sub {
		font-size: 13px;
		color: var(--fg2);
	}
	.late {
		color: var(--caution);
	}
	.chev {
		position: absolute;
		right: 14px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--fg2);
	}
	header {
		display: flex;
		align-items: center;
		min-height: 44px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--fg2);
	}
	.logo {
		width: 18px;
		height: 18px;
		border-radius: var(--radius-xs);
		background: var(--accent);
		color: var(--on-accent);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 44px;
		padding: 0 12px;
		border-radius: var(--radius-sm);
		background: var(--ctrl);
		border: 1px solid var(--ctrl-stroke);
		border-bottom: 2px solid var(--accent);
		color: var(--fg2);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--fg);
		font: inherit;
		outline: none;
	}
	section {
		display: flex;
		flex-direction: column;
	}
	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	.muted {
		color: var(--fg2);
		font-size: 14px;
		margin: 0;
	}
	.small {
		font-size: 12px;
	}
	.favs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.fav {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 8px 12px;
		color: var(--fg);
		text-decoration: none;
	}
	.fav svg {
		flex: none;
		color: var(--accent);
	}
	.fav-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.fav-name {
		font-size: 14px;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.fav-kind {
		font-size: 12px;
		color: var(--fg2);
	}
	.locate {
		align-self: flex-start;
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
		gap: 4px;
		padding-left: 10px;
		border-radius: var(--radius-sm);
	}
	.list li:hover {
		background: var(--subtle);
	}
	.list a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 0;
		min-height: 44px;
		color: var(--fg);
		text-decoration: none;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		font-size: 12px;
		color: var(--fg2);
	}
	.dist {
		font-size: 13px;
		color: var(--fg2);
		font-variant-numeric: tabular-nums;
		flex: none;
	}
</style>
