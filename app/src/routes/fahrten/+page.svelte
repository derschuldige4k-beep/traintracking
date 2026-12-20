<script lang="ts">
	import { page } from '$app/state';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { CATEGORIES, dayLabel, delayMin, duration, hm, km, monthLabel } from '#lib/lines.ts';

	let { data } = $props();

	const link = (changes: Record<string, string | null>) => {
		const q = new URLSearchParams(page.url.search);
		q.delete('geloescht');
		for (const [k, v] of Object.entries(changes)) v === null ? q.delete(k) : q.set(k, v);
		const s = q.toString();
		return s ? `?${s}` : '?';
	};

	// Liste nach Monaten gruppieren
	const groups = $derived.by(() => {
		const out: { label: string; trips: typeof data.trips; km: number }[] = [];
		for (const t of data.trips) {
			const label = monthLabel(t.depScheduled);
			let g = out.at(-1);
			if (!g || g.label !== label) out.push((g = { label, trips: [], km: 0 }));
			g.trips.push(t);
			g.km += t.km;
		}
		return out;
	});

	const tripDuration = (t: (typeof data.trips)[number]) => {
		const d = Date.parse(t.arrActual ?? t.arrScheduled ?? '') - Date.parse(t.depActual ?? t.depScheduled);
		return Number.isFinite(d) && d > 0 ? duration(d) : '';
	};

	const s = $derived(data.stats);
	const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
	const monthMax = $derived(Math.max(1, ...s.byMonth));
	const catMax = $derived(Math.max(1, ...s.byCategory.map((c) => c.count)));
	const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
	const hours = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
	const pct = $derived(s.withRealtime ? Math.round((s.punctual / s.withRealtime) * 100) : null);
	let hoverMonth = $state<number | null>(null);
</script>

<svelte:head><title>Fahrten – TrainTracking</title></svelte:head>

<div class="titlebar">
	<h1>Fahrten</h1>
	<a class="btn add" href="/fahrten/neu">+ Nachtragen</a>
</div>

{#if data.deleted}
	<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>Fahrt gelöscht.</span></div>
{/if}

<div class="controls">
	<div class="tabs" role="tablist" aria-label="Ansicht">
		<a role="tab" href={link({ ansicht: null })} aria-selected={data.view === 'liste'} class:active={data.view === 'liste'} data-sveltekit-replacestate>Liste<i></i></a>
		<a role="tab" href={link({ ansicht: 'statistik' })} aria-selected={data.view === 'statistik'} class:active={data.view === 'statistik'} data-sveltekit-replacestate>Statistik<i></i></a>
	</div>
	{#if data.years.length}
		<nav class="years" aria-label="Jahr">
			{#each data.years as y (y)}
				<a href={link({ jahr: String(y) })} class:active={data.year === y} data-sveltekit-replacestate>{y}</a>
			{/each}
			{#if data.years.length > 1}
				<a href={link({ jahr: 'alle' })} class:active={data.year === null} data-sveltekit-replacestate>Alle</a>
			{/if}
		</nav>
	{/if}
</div>

{#if data.trips.length === 0}
	<div class="card empty">
		<strong>Noch keine Fahrten{data.year ? ` in ${data.year}` : ''}</strong>
		<span>Checke auf der Startseite in eine Verbindung ein. Nach dem Auschecken erscheint die Fahrt hier.</span>
		<a class="btn" href="/">Zur Startseite</a>
	</div>
{:else if data.view === 'liste'}
	{#each groups as g (g.label)}
		<section>
			<h2 class="month">{g.label} <span>{g.trips.length} {g.trips.length === 1 ? 'Fahrt' : 'Fahrten'} · {km(g.km)}</span></h2>
			<ul class="card list">
				{#each g.trips as t (t.id)}
					{@const d = delayMin(t.arrScheduled, t.arrActual)}
					<li>
						<a href="/fahrten/{t.id}">
							<span class="date">
								<span>{dayLabel(t.depScheduled)}</span>
								<small>{hm(t.depActual ?? t.depScheduled)}–{hm(t.arrActual ?? t.arrScheduled)}</small>
							</span>
							<LineBadge line={t.line} category={t.category} />
							<span class="route">
								<span class="stations">{t.from} → {t.to}</span>
								<small>
									{[tripDuration(t), t.km ? km(t.km) : ''].filter(Boolean).join(' · ')}
									{#if d !== null && d > 0}<span class="late"> · +{d}</span>{/if}
									{#if t.note}<span title="Mit Notiz"> · ✎</span>{/if}
								</small>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
{:else}
	<div class="tiles">
		<div class="card tile"><span class="v">{s.count}</span><span class="l">Fahrten</span></div>
		<div class="card tile"><span class="v">{km(s.distanceKm)}</span><span class="l">Strecke</span></div>
		<div class="card tile"><span class="v">{hours(s.durationMin)}</span><span class="l">Zeit unterwegs</span></div>
		<div class="card tile">
			<span class="v">{pct === null ? '–' : `${pct} %`}</span>
			<span class="l">pünktlich angekommen{s.withRealtime ? ` (${s.punctual} von ${s.withRealtime})` : ''}</span>
		</div>
		<div class="card tile"><span class="v">{s.avgDelay === null ? '–' : `${s.avgDelay.toLocaleString('de-DE')} min`}</span><span class="l">Ø Verspätung bei Ankunft</span></div>
		<div class="card tile">
			<span class="v">{s.maxDelay ? `+${s.maxDelay.min} min` : '–'}</span>
			<span class="l">{s.maxDelay ? `größte Verspätung · ${s.maxDelay.line}, ${dayLabel(s.maxDelay.date)}` : 'größte Verspätung'}</span>
		</div>
	</div>
	<p class="note">Pünktlich heißt wie bei der DB: weniger als 6 Minuten zu spät. Gezählt werden nur Fahrten mit Echtzeitdaten.</p>

	{#if data.year !== null}
		<section class="card chart">
			<h2 class="section-title">Fahrten pro Monat</h2>
			<div class="bars" role="img" aria-label={`Fahrten pro Monat ${data.year}: ${s.byMonth.map((n, i) => `${MONTHS[i]} ${n}`).join(', ')}`}>
				{#each s.byMonth as n, i (i)}
					<div class="col" role="presentation" onmouseenter={() => (hoverMonth = i)} onmouseleave={() => (hoverMonth = null)}>
						{#if hoverMonth === i}<span class="tip">{MONTHS[i]}: {n} {n === 1 ? 'Fahrt' : 'Fahrten'}</span>{/if}
						<span class="val">{n || ''}</span>
						<span class="bar" style="height:{(n / monthMax) * 100}%"></span>
						<span class="m">{MONTHS[i].slice(0, 1)}</span>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section class="card chart">
		<h2 class="section-title">Verkehrsmittel</h2>
		<ul class="hbars">
			{#each s.byCategory as c (c.category)}
				<li>
					<span class="hl">{catLabel(c.category)}</span>
					<span class="track"><span class="hb" style="width:{(c.count / catMax) * 100}%"></span></span>
					<span class="hv">{c.count} · {km(Math.round(c.km))}</span>
				</li>
			{/each}
		</ul>
	</section>

	<div class="tops">
		<section class="card chart">
			<h2 class="section-title">Häufigste Linien</h2>
			<ol class="rank">
				{#each s.topLines as l (l.line)}
					<li><LineBadge line={l.line} category={l.category} /><span class="grow"></span><span class="cnt">{l.count}×</span></li>
				{/each}
			</ol>
		</section>
		<section class="card chart">
			<h2 class="section-title">Häufigste Halte</h2>
			<ol class="rank">
				{#each s.topStations as st (st.name)}
					<li><span class="grow name">{st.name}</span><span class="cnt">{st.count}×</span></li>
				{/each}
			</ol>
		</section>
	</div>
	{#if s.topRoutes.length}
		<section class="card chart">
			<h2 class="section-title">Häufigste Strecken <span class="opt">(beide Richtungen)</span></h2>
			<ol class="rank">
				{#each s.topRoutes as r (r.from + r.to)}
					<li><span class="grow name">{r.from} ↔ {r.to}</span><span class="cnt">{r.count}×</span></li>
				{/each}
			</ol>
		</section>
	{/if}
{/if}

<style>
	.titlebar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.add {
		height: 36px;
		text-decoration: none;
	}
	.controls {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.tabs {
		display: flex;
		gap: 4px;
	}
	.tabs a,
	.years a {
		height: 40px;
		padding: 0 12px;
		border-radius: var(--radius-sm);
		color: var(--fg2);
		text-decoration: none;
		font-size: 14px;
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
	}
	.tabs a.active {
		color: var(--fg);
		font-weight: 600;
	}
	.tabs i {
		width: 16px;
		height: 3px;
		border-radius: 2px;
	}
	.tabs a.active i {
		background: var(--accent);
	}
	.years {
		display: flex;
		gap: 6px;
		overflow-x: auto;
	}
	.years a {
		height: 32px;
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		flex: none;
	}
	.years a.active {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.empty {
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: flex-start;
	}
	.empty span {
		color: var(--fg2);
		font-size: 14px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.month {
		font-size: 14px;
		font-weight: 600;
		margin: 0;
	}
	.month span,
	.opt {
		font-weight: 400;
		color: var(--fg2);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 4px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.list a {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		min-height: 48px;
		border-radius: var(--radius-sm);
		color: inherit;
		text-decoration: none;
	}
	.list a:hover {
		background: var(--subtle);
	}
	.date {
		width: 82px;
		flex: none;
		display: flex;
		flex-direction: column;
		font-size: 14px;
		font-weight: 600;
	}
	.date small,
	.route small {
		font-size: 12px;
		font-weight: 400;
		color: var(--fg2);
		font-variant-numeric: tabular-nums;
	}
	.route {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.stations {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.late {
		color: var(--caution);
		font-weight: 600;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	@media (min-width: 560px) {
		.tiles {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.tile {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.tile .v {
		font-size: 22px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.tile .l {
		font-size: 12px;
		color: var(--fg2);
	}
	.note {
		margin: -8px 0 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.chart {
		padding: 12px 14px;
	}
	.chart .section-title {
		margin: 0 0 4px;
	}
	.bars {
		display: grid;
		grid-template-columns: repeat(12, 1fr);
		gap: 2px;
		height: 140px;
		align-items: end;
	}
	.col {
		position: relative;
		height: 100%;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		gap: 2px;
		padding-bottom: 18px;
	}
	.bar {
		width: min(70%, 22px);
		min-height: 0;
		background: var(--accent);
		border-radius: 4px 4px 0 0;
	}
	.val {
		font-size: 11px;
		color: var(--fg2);
		font-variant-numeric: tabular-nums;
	}
	.m {
		position: absolute;
		bottom: 0;
		font-size: 11px;
		color: var(--fg2);
	}
	.tip {
		position: absolute;
		top: -6px;
		white-space: nowrap;
		padding: 3px 8px;
		border-radius: var(--radius-xs);
		background: var(--card);
		border: 1px solid var(--stroke);
		box-shadow: var(--shadow);
		font-size: 12px;
		z-index: 1;
	}
	.hbars,
	.rank {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.hbars li {
		display: grid;
		grid-template-columns: 96px 1fr auto;
		align-items: center;
		gap: 10px;
		font-size: 14px;
	}
	.hbars .track {
		height: 8px;
		border-radius: var(--radius-xs);
		background: var(--subtle);
		overflow: hidden;
	}
	.hb {
		display: block;
		height: 100%;
		background: var(--accent);
		border-radius: var(--radius-xs);
	}
	.hv {
		font-size: 12px;
		color: var(--fg2);
		font-variant-numeric: tabular-nums;
	}
	.tops {
		display: grid;
		gap: 8px;
	}
	@media (min-width: 560px) {
		.tops {
			grid-template-columns: 1fr 1fr;
		}
	}
	.rank li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 14px;
		min-height: 24px;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cnt {
		color: var(--fg2);
		font-variant-numeric: tabular-nums;
	}
</style>
