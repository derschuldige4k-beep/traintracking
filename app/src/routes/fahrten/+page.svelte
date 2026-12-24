<script lang="ts">
	import { page } from '$app/state';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import YearCalendar from '#lib/components/YearCalendar.svelte';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';
	import { enhance } from '$app/forms';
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

	// Geplante Fahrten nach Tag und Reiseabschnitt (Hinfahrt/Rückfahrt) gruppieren
	const planGroups = $derived.by(() => {
		const out: { key: string; title: string; plans: typeof data.plans }[] = [];
		for (const p of data.plans) {
			const key = `${dayLabel(p.dep_scheduled)}|${p.label}`;
			let g = out.at(-1);
			if (!g || g.key !== key) out.push((g = { key, title: [dayLabel(p.dep_scheduled), p.label].filter(Boolean).join(' · '), plans: [] }));
			g.plans.push(p);
		}
		return out;
	});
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
		<a role="tab" href={link({ ansicht: 'geplant' })} aria-selected={data.view === 'geplant'} class:active={data.view === 'geplant'} data-sveltekit-replacestate>Geplant<i></i></a>
	</div>
	{#if data.claims > 0}
		<a class="claimlink" href="/fahrten/entschaedigung">€ {data.claims} {data.claims === 1 ? 'Fahrt' : 'Fahrten'}: Entschädigung möglich ›</a>
	{/if}
	{#if data.years.length && data.view !== 'geplant'}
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

{#if data.view === 'geplant'}
	{#if data.planResult}
		<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>{data.planResult}</span></div>
	{/if}
	<a class="btn import" href="/fahrten/geplant/import">Ticket importieren (PDF)</a>
	{#if data.plans.length === 0}
		<div class="card empty">
			<strong>Keine geplanten Fahrten</strong>
			<span>Importiere ein DB-Online-Ticket. Am Reisetag erscheint die Fahrt auf der Startseite und lässt sich mit einem Tipp einchecken.</span>
		</div>
	{:else}
		{#each planGroups as g (g.key)}
			<section>
				<h2 class="month">{g.title}</h2>
				<ul class="card list">
					{#each g.plans as p (p.id)}
						{@const past = Date.parse(p.arr_scheduled) < Date.now()}
						<li class="plan">
							<a href={p.status === 'erledigt' && p.checkin_id ? `/fahrten/${p.checkin_id}` : `/geplant/${p.id}`}>
								<span class="date">
									<span>{hm(p.dep_scheduled)}</span>
									<small>an {hm(p.arr_scheduled)}</small>
								</span>
								<LineBadge line={p.line} category={p.category} />
								<span class="route">
									<span class="stations">{p.from_name} → {p.to_name}</span>
									<small>
										{#if p.status === 'erledigt'}<span class="done">✓ gefahren</span>{:else if past}<span class="late">Nicht eingecheckt · antippen zum Nachtragen</span>{:else}{[p.dep_track ? `Gl. ${p.dep_track}` : '', p.reservation].filter(Boolean).join(' · ') || 'antippen zum Einchecken'}{/if}
									</small>
								</span>
							</a>
							{#if p.status !== 'erledigt'}
								<form method="POST" action="?ansicht=geplant&/planLoeschen" use:enhance>
									<input type="hidden" name="id" value={p.id} />
									<button class="del" type="submit" aria-label="Geplante Fahrt löschen" onclick={(e) => { if (!confirm('Geplante Fahrt löschen?')) e.preventDefault(); }}>
										<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
									</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	{/if}
{:else if data.trips.length === 0}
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
									<OperatorIcon name={t.agency} />{[tripDuration(t), t.km ? km(t.km) : ''].filter(Boolean).join(' · ')}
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
	{#if data.year !== null && s.count >= 5}
		<a class="card wrapped-link" href="/rueckblick/{data.year}">
			<strong>Jahresrückblick {data.year}</strong>
			<span>Dein Jahr in Karten zum Durchwischen ›</span>
		</a>
	{/if}
	{#if s.count > 0}
		<a class="card collect-link" href="/sammlung">
			<span class="ci" aria-hidden="true">🏅</span>
			<span><strong>Sammlung</strong><small>Bahnhofskarte, Bundesländer, Linien und Abzeichen ›</small></span>
		</a>
		<a class="card collect-link" href="/fahrten/deutschlandticket{data.year !== null ? `?jahr=${data.year}` : ''}">
			<span class="ci" aria-hidden="true">🎫</span>
			<span><strong>Lohnt sich mein Deutschlandticket?</strong><small>Einzelpreise pro Monat gegen den Ticketpreis ›</small></span>
		</a>
	{/if}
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
	<p class="note">
		Pünktlich heißt wie bei der DB: weniger als 6 Minuten zu spät. Gezählt werden alle Fahrten mit tatsächlicher Ankunftszeit – aus der Echtzeit oder von dir eingetragen.
		{#if s.count > s.withRealtime}{s.count - s.withRealtime} {s.count - s.withRealtime === 1 ? 'Fahrt hat' : 'Fahrten haben'} keine Ankunftszeit und {s.count - s.withRealtime === 1 ? 'zählt' : 'zählen'} nicht mit.{/if}
	</p>

	{#if data.year !== null}
		<YearCalendar trips={data.trips} year={data.year} />
	{:else}
		{#each data.years as y (y)}
			<YearCalendar trips={data.trips.filter((t) => t.depScheduled.slice(0, 4) === String(y) || t.depScheduled.slice(0, 4) === String(y - 1))} year={y} />
		{/each}
	{/if}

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
	.wrapped-link {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 12px 14px;
		color: #ffffff;
		text-decoration: none;
		border: 0;
		background: linear-gradient(135deg, #1e3c72, #2a5298 55%, #8e2de2);
	}
	.wrapped-link span {
		font-size: 13px;
		opacity: 0.9;
	}
	.collect-link {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 14px;
		color: inherit;
		text-decoration: none;
	}
	.collect-link > span:last-child {
		display: flex;
		flex-direction: column;
	}
	.collect-link small {
		color: var(--fg2);
		font-size: 13px;
	}
	.ci {
		font-size: 24px;
	}
	.claimlink {
		align-self: flex-start;
		font-size: 14px;
		font-weight: 600;
		text-decoration: none;
	}
	.import {
		align-self: flex-start;
		text-decoration: none;
	}
	.plan {
		display: flex;
		align-items: center;
	}
	.plan > a {
		flex: 1;
		min-width: 0;
	}
	.plan form {
		display: flex;
	}
	.del {
		width: 40px;
		height: 40px;
		border: 0;
		background: none;
		color: var(--fg2);
		border-radius: var(--radius-sm);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.del:hover {
		background: var(--subtle);
		color: var(--critical);
	}
	.done {
		color: var(--success);
	}
	.plan .stations {
		white-space: normal;
		overflow-wrap: break-word;
	}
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
