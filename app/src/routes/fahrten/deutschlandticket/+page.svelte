<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	const euro = (c: number, digits = 0) => (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits });
	const euro2 = (c: number) => euro(c, 2);
	const input = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
	const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
	const LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

	const t = $derived(data.totals);
	const saved = $derived(t.value - t.ticket);
	const estShare = $derived(t.value ? Math.round((t.estimated / t.value) * 100) : 0);
	const max = $derived(Math.max(1, ...data.months.map((m) => Math.max(m.value, m.ticket ?? 0))));
	const pct = (c: number) => `${(c / max) * 100}%`;

	let active = $state<number | null>(null);
	const am = $derived(active === null ? null : data.months[active]);

	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
	// svelte-ignore state_referenced_locally
	let mode = $state(data.config.mode);
	let showSettings = $state(false);
</script>

<svelte:head><title>Deutschlandticket – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten?ansicht=statistik" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Lohnt sich mein Deutschlandticket?</h1>
</div>

{#if data.years.length > 1}
	<nav class="years" aria-label="Jahr">
		{#each data.years as y (y)}<a href="?jahr={y}" class:on={y === data.year} aria-current={y === data.year ? 'page' : undefined} data-sveltekit-replacestate>{y}</a>{/each}
	</nav>
{/if}

{#if form && 'message' in form && form.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}

{#if t.months === 0}
	<div class="card verdict">
		<strong>Kein Ticket in {data.year}</strong>
		<span>Laut deinen Einstellungen hattest du {data.year} kein Deutschlandticket. Passe „Seit“ und „Bis“ unten an.</span>
	</div>
{:else}
	<div class="card verdict" class:good={saved >= 0}>
		<span class="big">{saved >= 0 ? `${euro(saved)} gespart` : `${euro(-saved)} draufgezahlt`}</span>
		<span>
			Einzeln hätten deine Nahverkehrsfahrten {data.year} rund <strong>{euro(t.value)}</strong> gekostet, das Ticket {euro(t.ticket)}
			({t.months} {t.months === 1 ? 'Monat' : 'Monate'}). Gelohnt hat es sich in {t.goodMonths} von {t.months} Monaten.
		</span>
		{#if estShare > 0}<small>{estShare} % des Betrags sind geschätzt. Trag unten die Preise deiner häufigsten Strecken ein, dann wird es genauer.</small>{/if}
	</div>

	<section class="card chart">
		<h2 class="section-title">Pro Monat</h2>
		<div class="plot" role="img" aria-label={`Einzelpreise pro Monat ${data.year}: ${data.months.map((m, i) => `${MONTHS[i]} ${euro(m.value)}${m.ticket !== null ? `, Ticket ${euro(m.ticket)}` : ''}`).join('; ')}`}>
			{#each data.months as m, i (m.month)}
				<button type="button" class="col" class:dim={active !== null && active !== i} onmouseenter={() => (active = i)} onmouseleave={() => (active = null)} onclick={() => (active = i)} aria-label="{LONG[i]}">
					<span class="bar">
						{#if m.estimated}<span class="seg est" style="height:{pct(m.estimated)}"></span>{/if}
						{#if m.exact}<span class="seg ex" style="height:{pct(m.exact)}"></span>{/if}
					</span>
					{#if m.ticket !== null}<span class="tick" style="bottom:{pct(m.ticket)}"></span>{/if}
					<span class="lbl">{MONTHS[i].slice(0, 1)}</span>
				</button>
			{/each}
		</div>
		<div class="legend">
			<span><i class="sw ex"></i>Preis bekannt</span>
			<span><i class="sw est"></i>geschätzt</span>
			<span><i class="sw tk"></i>Ticketpreis</span>
		</div>
		<p class="detail" aria-live="polite">
			{#if am}
				<strong>{LONG[active!]}:</strong> {am.trips} {am.trips === 1 ? 'Fahrt' : 'Fahrten'}, einzeln {euro2(am.value)}{#if am.ticket !== null}{' '}· Ticket {euro2(am.ticket)} · <span class:pos={am.value >= am.ticket} class:neg={am.value < am.ticket}>{am.value >= am.ticket ? '+' : '−'}{euro2(Math.abs(am.value - am.ticket))}</span>{:else}{' '}· kein Ticket{/if}
			{:else}
				Tippe auf einen Monat für Details.
			{/if}
		</p>
	</section>

	<section class="card tablebox">
		<table>
			<thead><tr><th>Monat</th><th>Fahrten</th><th>Einzeln</th><th>Ticket</th><th>Differenz</th></tr></thead>
			<tbody>
				{#each data.months as m, i (m.month)}
					<tr class:none={m.ticket === null}>
						<td>{LONG[i]}</td>
						<td>{m.trips}</td>
						<td>{euro(m.value)}</td>
						<td>{m.ticket === null ? '–' : euro2(m.ticket)}</td>
						<td class:pos={m.ticket !== null && m.value >= m.ticket} class:neg={m.ticket !== null && m.value < m.ticket}>
							{m.ticket === null ? '' : `${m.value >= m.ticket ? '+' : '−'}${euro(Math.abs(m.value - m.ticket))}`}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>
{/if}

<section>
	<h2 class="section-title">Deine häufigsten Strecken</h2>
	<p class="hint">Preis für eine einfache Fahrt, 2. Klasse, so wie du ihn ohne Deutschlandticket zahlen würdest. Gilt in beide Richtungen. Leer lassen = Schätzung.</p>
	{#if data.routes.length === 0}
		<div class="card empty">Keine Nahverkehrsfahrten in {data.year}.</div>
	{:else}
		<div class="card routes">
			{#each data.routes as r (r.from + r.to)}
				<form method="POST" action="?/strecke" class="rrow" use:enhance={keep}>
					<input type="hidden" name="from" value={r.from} />
					<input type="hidden" name="to" value={r.to} />
					<span class="rname"><strong>{r.from} – {r.to}</strong><small>{r.trips}× · {Math.round(r.km)} km{r.cents === null ? ` · geschätzt ${euro2(r.estimate)}` : ''}</small></span>
					<label class="rin"><span class="sr">Preis {r.from} – {r.to}</span><input name="preis" inputmode="decimal" value={input(r.cents)} placeholder={input(r.estimate)} /> €</label>
					<button class="btn" type="submit">OK</button>
				</form>
			{/each}
		</div>
	{/if}
	{#if data.fern}<p class="hint">{data.fern} Fernverkehrsfahrten (ICE, IC, EC …) zählen nicht mit, dafür gilt das Deutschlandticket nicht.</p>{/if}
</section>

<section>
	<button class="btn" type="button" onclick={() => (showSettings = !showSettings)} aria-expanded={showSettings}>{showSettings ? 'Einstellungen ausblenden' : 'Ticket und Schätzung einstellen'}</button>
	{#if showSettings}
		<form method="POST" action="?/einstellungen" class="card settings" use:enhance={keep}>
			<fieldset>
				<legend>Dein Ticket</legend>
				<label><input type="radio" name="mode" value="standard" bind:group={mode} /> Deutschlandticket (regulärer Preis, 2027: 66,80 €)</label>
				<label><input type="radio" name="mode" value="job" bind:group={mode} /> Jobticket (95 % des regulären Preises)</label>
				<label><input type="radio" name="mode" value="eigen" bind:group={mode} /> Eigener Monatspreis</label>
				{#if mode === 'eigen'}<label class="field">Monatspreis (€)<input name="own" inputmode="decimal" value={input(data.config.ownCents)} /></label>{/if}
				<div class="two">
					<label class="field">Seit<input type="month" name="since" value={data.config.since} min="2023-05" required /></label>
					<label class="field">Bis (leer = läuft noch)<input type="month" name="until" value={data.config.until ?? ''} min="2023-05" /></label>
				</div>
			</fieldset>
			<fieldset>
				<legend>Schätzung für Strecken ohne Preis</legend>
				<p class="hint">Preis = Grundpreis + Preis pro km, mindestens der Mindestpreis. Die Voreinstellung ist grob; passe sie an deinen Tarif an.</p>
				<div class="three">
					<label class="field">Mindestpreis (€)<input name="min" inputmode="decimal" value={input(data.config.minCents)} /></label>
					<label class="field">Grundpreis (€)<input name="base" inputmode="decimal" value={input(data.config.baseCents)} /></label>
					<label class="field">pro km (€)<input name="perkm" inputmode="decimal" value={input(data.config.perKmCents)} /></label>
				</div>
			</fieldset>
			<button class="btn primary" type="submit">Speichern</button>
		</form>
	{/if}
</section>

<p class="hint">Nicht berücksichtigt: Tages- oder Gruppentickets, BahnCard-Rabatte und Fahrten, die du gar nicht gemacht hättest, wenn du das Ticket nicht hättest.</p>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.head h1 {
		font-size: 20px;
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
	.years {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.years a {
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--stroke);
		color: var(--fg);
		text-decoration: none;
		font-size: 14px;
		min-height: 32px;
		display: flex;
		align-items: center;
	}
	.years a.on {
		background: var(--accent);
		color: var(--on-accent);
		border-color: transparent;
	}
	.verdict {
		padding: 14px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 14px;
	}
	.big {
		font-size: 26px;
		font-weight: 700;
		color: var(--critical);
	}
	.good .big {
		color: var(--success);
	}
	.verdict small {
		color: var(--fg2);
	}
	.chart {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.plot {
		display: grid;
		grid-template-columns: repeat(12, 1fr);
		gap: 4px;
		height: 160px;
	}
	.col {
		all: unset;
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		cursor: pointer;
		padding-bottom: 18px;
	}
	.col:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		border-radius: 4px;
	}
	.col.dim .bar {
		opacity: 0.45;
	}
	.bar {
		position: relative;
		flex: 1;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 2px;
	}
	.seg {
		display: block;
		width: 100%;
		max-width: 26px;
		margin: 0 auto;
	}
	.seg:first-child {
		border-radius: 4px 4px 0 0;
	}
	.seg.ex {
		background: var(--cal-3);
	}
	.seg.est {
		background: var(--cal-1);
	}
	.tick {
		position: absolute;
		left: 0;
		right: 0;
		margin-bottom: 18px;
		border-top: 2px dashed var(--fg);
		pointer-events: none;
	}
	.lbl {
		position: absolute;
		bottom: 0;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 11px;
		color: var(--fg2);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		font-size: 12px;
		color: var(--fg2);
	}
	.legend span {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.sw {
		width: 12px;
		height: 12px;
		border-radius: 3px;
		display: inline-block;
	}
	.sw.ex {
		background: var(--cal-3);
	}
	.sw.est {
		background: var(--cal-1);
	}
	.sw.tk {
		height: 0;
		border-top: 2px dashed var(--fg);
		border-radius: 0;
	}
	.detail {
		margin: 0;
		font-size: 13px;
		color: var(--fg2);
		min-height: 20px;
	}
	.detail strong {
		color: var(--fg);
	}
	.pos {
		color: var(--success);
		font-weight: 600;
	}
	.neg {
		color: var(--critical);
		font-weight: 600;
	}
	.tablebox {
		padding: 4px 0;
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 7px 10px;
		text-align: right;
		white-space: nowrap;
	}
	th:first-child,
	td:first-child {
		text-align: left;
	}
	th {
		color: var(--fg2);
		font-weight: 600;
		font-size: 12px;
	}
	tbody tr {
		border-top: 1px solid var(--stroke);
	}
	tr.none td {
		color: var(--fg2);
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: stretch;
	}
	section > .btn {
		align-self: flex-start;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.empty {
		padding: 14px;
		color: var(--fg2);
	}
	.routes {
		padding: 4px 0;
	}
	.rrow {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 8px;
		align-items: center;
		padding: 8px 14px;
	}
	.rrow + .rrow {
		border-top: 1px solid var(--stroke);
	}
	.rname {
		display: flex;
		flex-direction: column;
		min-width: 0;
		font-size: 14px;
	}
	.rname strong {
		font-weight: 600;
		overflow-wrap: break-word;
	}
	.rname small {
		color: var(--fg2);
		font-size: 12px;
	}
	.rin {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 14px;
	}
	.rin input {
		width: 64px;
	}
	input:not([type='radio']) {
		height: 40px;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
		min-width: 0;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	.settings {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	legend {
		font-weight: 600;
		margin-bottom: 4px;
	}
	fieldset > label:not(.field) {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: 14px;
		min-height: 32px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	.two,
	.three {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.three {
		grid-template-columns: 1fr 1fr 1fr;
	}
	.settings .btn {
		align-self: flex-start;
	}
</style>
