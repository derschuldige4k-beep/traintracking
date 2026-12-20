<script lang="ts">
	import { enhance } from '$app/forms';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { hm, longDate } from '#lib/lines.ts';

	let { data, form } = $props();

	const euro = (c: number | null) => (c === null ? '–' : (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }));
	const day = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
	const now = Date.now();
	const daysLeft = (iso: string) => Math.ceil((Date.parse(iso) - now) / 86400000);

	const groups = $derived.by(() => {
		const open = data.claims.filter((c) => c.status === 'offen' && Date.parse(c.deadline) > now);
		const expired = data.claims.filter((c) => c.status === 'offen' && Date.parse(c.deadline) <= now);
		return [
			{ key: 'offen', title: 'Offen', list: open },
			{ key: 'eingereicht', title: 'Eingereicht', list: data.claims.filter((c) => c.status === 'eingereicht') },
			{ key: 'ausgezahlt', title: 'Erledigt', list: data.claims.filter((c) => c.status === 'ausgezahlt') },
			{ key: 'abgelaufen', title: 'Frist abgelaufen', list: expired },
			{ key: 'ignoriert', title: 'Ausgeblendet', list: data.claims.filter((c) => c.status === 'ignoriert') }
		].filter((g) => g.list.length);
	});

	// Zeitkarten: Fälle pro Monat sammeln, Auszahlung erst ab 4 €
	const flatMonths = $derived.by(() => {
		const m = new Map<string, { label: string; cents: number; count: number }>();
		for (const c of data.claims) {
			if (c.status !== 'offen' || !c.ticket || c.ticket === 'einzel' || c.estimateCents === null || Date.parse(c.deadline) <= now) continue;
			const label = new Date(c.depScheduled).toLocaleDateString('de-DE', { month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
			const e = m.get(label) ?? { label, cents: 0, count: 0 };
			e.cents += c.estimateCents;
			e.count++;
			m.set(label, e);
		}
		return [...m.values()];
	});

	function copyText(c: (typeof data.claims)[number]) {
		return [
			`Reisedatum: ${day(c.depScheduled)}`,
			`Startbahnhof: ${c.from}`,
			`Zielbahnhof: ${c.to}`,
			`Zug: ${c.line}${c.number && !c.line.includes(c.number) ? ` (${c.number})` : ''}`,
			`Geplante Abfahrt: ${hm(c.depScheduled)}`,
			`Geplante Ankunft: ${hm(c.arrScheduled)}`,
			`Tatsächliche Ankunft: ${hm(c.arrActual)} (+${c.delay} Min.)`
		].join('\n');
	}
	let copied = $state<number | null>(null);
	async function copy(c: (typeof data.claims)[number]) {
		try {
			await navigator.clipboard.writeText(copyText(c));
			copied = c.id;
			setTimeout(() => (copied = null), 2000);
		} catch {
			copied = -1;
		}
	}
	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<svelte:head><title>Entschädigungen – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Entschädigungen</h1>
</div>

<div class="card info">
	<p>
		Bei <strong>60 Minuten</strong> Verspätung am Ziel deiner Fahrkarte gibt es <strong>25 %</strong>, ab <strong>120 Minuten 50 %</strong> des Fahrpreises der einfachen
		Fahrt. Mit Deutschlandticket oder Zeitkarte gibt es einen festen Betrag pro Fall (Nahverkehr 1,50 €), höchstens 25 % des Ticketpreises. Beträge unter
		4 € zahlt die DB nicht aus – Fälle sammeln. Frist: <strong>3 Monate</strong> nach der Fahrt.
	</p>
	<p class="small">
		Die App kennt nur einzelne Züge. Maßgeblich ist die Ankunft am Ziel der Fahrkarte; auch ein verpasster Anschluss kann zählen. Bus, Tram und U-Bahn sind nicht
		dabei. Antrag stellen musst du selbst – im DB Navigator oder auf <a href="https://www.bahn.de/service/informationen-buchung/fahrgastrechte" target="_blank" rel="noopener noreferrer">bahn.de/fahrgastrechte</a>.
	</p>
	<form method="POST" action="?/standard" class="std" use:enhance={keep}>
		<label for="std">Mein übliches Ticket</label>
		<select id="std" name="ticket" onchange={(e) => (e.currentTarget.form as HTMLFormElement).requestSubmit()}>
			{#if !data.defaultTicket}<option value="" selected disabled>bitte wählen</option>{/if}
			{#each data.tickets as t (t.id)}<option value={t.id} selected={data.defaultTicket === t.id}>{t.label}</option>{/each}
		</select>
	</form>
</div>

{#if form && 'message' in form && form.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}

{#if flatMonths.length}
	<div class="card months">
		{#each flatMonths as m (m.label)}
			<div class="mrow">
				<span>{m.label}: {m.count} {m.count === 1 ? 'Fall' : 'Fälle'}</span>
				<strong class:low={m.cents < 400}>{euro(m.cents)}</strong>
			</div>
		{/each}
		<span class="small">Pauschalen pro Monat gesammelt einreichen; unter 4 € wird nichts ausgezahlt.</span>
	</div>
{/if}

{#if data.claims.length === 0}
	<div class="card empty">
		<strong>Keine Fahrt mit 60 Minuten Verspätung</strong>
		<span>In den letzten 12 Monaten kam keine deiner Bahnfahrten 60 Minuten oder mehr zu spät an.</span>
	</div>
{/if}

{#each groups as g (g.key)}
	<section>
		<h2 class="section-title">{g.title} <span class="cnt">{g.list.length}</span></h2>
		<div class="claims">
			{#each g.list as c (c.id)}
				<details class="card claim" id="t{c.id}">
					<summary>
						<span class="top">
							<LineBadge line={c.line} category={c.category} />
							<span class="route">{c.from} → {c.to}</span>
							<span class="delay">+{c.delay}</span>
						</span>
						<span class="sub">
							{longDate(c.depScheduled)}
							{#if g.key === 'offen'} · <span class:urgent={daysLeft(c.deadline) <= 14}>Frist bis {day(c.deadline)} ({daysLeft(c.deadline)} Tage)</span>{/if}
							{#if c.estimateCents !== null} · ca. {euro(c.estimateCents)}{/if}
						</span>
					</summary>
					<div class="body">
						<pre>{copyText(c)}</pre>
						<button class="btn" type="button" onclick={() => copy(c)}>{copied === c.id ? 'Kopiert ✓' : 'Angaben kopieren'}</button>
						<form method="POST" action="?/fall" class="fields" use:enhance={keep}>
							<input type="hidden" name="id" value={c.id} />
							<label>
								Ticket
								<select name="ticket">
									{#each data.tickets as t (t.id)}<option value={t.id} selected={c.ticket === t.id}>{t.label}</option>{/each}
								</select>
							</label>
							<label>
								Preis der einfachen Fahrt (€)
								<input name="preis" inputmode="decimal" value={c.priceCents !== null ? (c.priceCents / 100).toFixed(2).replace('.', ',') : ''} placeholder="nur bei Einzelfahrkarte" />
							</label>
							<button class="btn" type="submit">Speichern</button>
						</form>
						<form method="POST" action="?/fall" class="status" use:enhance={keep}>
							<input type="hidden" name="id" value={c.id} />
							{#if c.status !== 'eingereicht'}<button class="btn primary" name="status" value="eingereicht">Als eingereicht markieren</button>{/if}
							{#if c.status === 'eingereicht'}<button class="btn primary" name="status" value="ausgezahlt">Ausgezahlt</button>{/if}
							{#if c.status !== 'offen'}<button class="btn" name="status" value="offen">Wieder offen</button>{/if}
							{#if c.status !== 'ignoriert'}<button class="btn" name="status" value="ignoriert">Ausblenden</button>{/if}
						</form>
						<a class="trip" href="/fahrten/{c.id}">Zur Fahrt ›</a>
					</div>
				</details>
			{/each}
		</div>
	</section>
{/each}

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
	.info,
	.months,
	.empty {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.info p {
		margin: 0;
		font-size: 14px;
	}
	.small {
		font-size: 12px !important;
		color: var(--fg2);
	}
	.std {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	select,
	.fields input {
		height: 40px;
		padding: 0 10px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
		font-weight: 400;
		min-width: 0;
	}
	.mrow {
		display: flex;
		justify-content: space-between;
		font-size: 14px;
	}
	.low {
		color: var(--fg2);
	}
	.empty span {
		color: var(--fg2);
		font-size: 14px;
	}
	.cnt {
		color: var(--fg2);
		font-weight: 400;
	}
	.claims {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.claim summary {
		list-style: none;
		cursor: pointer;
		padding: 10px 14px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.claim summary::-webkit-details-marker {
		display: none;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.route {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: break-word;
	}
	.delay {
		color: var(--critical);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.sub {
		font-size: 13px;
		color: var(--fg2);
	}
	.urgent {
		color: var(--caution);
		font-weight: 600;
	}
	.body {
		padding: 0 14px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
	}
	pre {
		margin: 0;
		width: 100%;
		padding: 10px 12px;
		border-radius: var(--radius-sm);
		background: var(--subtle);
		font: inherit;
		font-size: 13px;
		white-space: pre-wrap;
	}
	.fields {
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: 100%;
	}
	.fields label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	.fields .btn {
		align-self: flex-start;
	}
	.status {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.trip {
		font-size: 14px;
		text-decoration: none;
	}
</style>
