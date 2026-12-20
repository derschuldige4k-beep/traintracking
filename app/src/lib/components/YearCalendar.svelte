<script lang="ts">
	import { onMount, tick } from 'svelte';
	import LineBadge from './LineBadge.svelte';
	import { hm, km as kmLabel } from '#lib/lines.ts';

	/*
	  Jahresraster wie bei GitHub: eine Spalte pro Woche (Mo–So), jeder Tag nach Anzahl der Fahrten eingefärbt.
	  Tippen (oder mit der Maus darüberfahren) zeigt den Tag mit seinen Fahrten. Pfeiltasten wechseln den Tag.
	*/
	type T = { id: number; line: string; category: string; from: string; to: string; depScheduled: string; depActual: string | null; km: number };
	let { trips, year }: { trips: T[]; year: number } = $props();

	const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
	const longFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
	const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
	const DAY = 86400000;
	const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10); // ms = UTC-Mitternacht eines Kalendertags

	// Fahrten nach deutschem Kalendertag
	const byDay = $derived.by(() => {
		const m = new Map<string, T[]>();
		for (const t of trips) {
			const k = keyFmt.format(new Date(t.depScheduled));
			const l = m.get(k);
			if (l) l.push(t);
			else m.set(k, [t]);
		}
		for (const l of m.values()) l.sort((a, b) => Date.parse(a.depActual ?? a.depScheduled) - Date.parse(b.depActual ?? b.depScheduled));
		return m;
	});

	const level = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);

	// Raster: ab Montag vor dem 1. Januar bis 31. Dezember
	const grid = $derived.by(() => {
		const first = Date.UTC(year, 0, 1);
		const last = Date.UTC(year, 11, 31);
		const start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY;
		const weeks: { key: string; ms: number; inYear: boolean; n: number }[][] = [];
		const months: { label: string; col: number }[] = [];
		for (let ms = start, i = 0; ms <= last; ms += DAY, i++) {
			const col = Math.floor(i / 7);
			const d = new Date(ms);
			const inYear = ms >= first;
			if (inYear && d.getUTCDate() === 1) months.push({ label: MONTHS[d.getUTCMonth()], col });
			const key = keyOf(ms);
			(weeks[col] ??= []).push({ key, ms, inYear, n: inYear ? (byDay.get(key)?.length ?? 0) : 0 });
		}
		return { weeks, months };
	});

	// Kennzahlen des Jahres
	const summary = $derived.by(() => {
		let active = 0, best = 0, bestKey = '', streak = 0, longest = 0;
		for (const w of grid.weeks)
			for (const d of w) {
				if (!d.inYear) continue;
				if (d.n > 0) {
					active++;
					streak++;
					longest = Math.max(longest, streak);
					if (d.n > best) {
						best = d.n;
						bestKey = d.key;
					}
				} else streak = 0;
			}
		return { active, best, bestKey, longest };
	});

	let selected = $state<string | null>(null);
	let hovered = $state<string | null>(null);
	const shown = $derived(hovered ?? selected);
	const shownTrips = $derived(shown ? (byDay.get(shown) ?? []) : []);
	const labelOf = (key: string) => longFmt.format(new Date(key + 'T00:00:00Z'));
	const tripsWord = (n: number) => (n === 0 ? 'keine Fahrt' : n === 1 ? '1 Fahrt' : `${n} Fahrten`);

	// Tastatur: ein Tab-Stopp für das ganze Raster, Pfeiltasten bewegen sich darin
	let focusKey = $state<string | null>(null);
	const todayKey = keyFmt.format(new Date());
	const defaultFocus = $derived(focusKey ?? (todayKey.startsWith(String(year)) ? todayKey : `${year}-01-01`));
	let gridEl: HTMLDivElement;
	async function move(e: KeyboardEvent, key: string) {
		const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
		if (!step) return;
		e.preventDefault();
		const ms = Date.parse(key + 'T00:00:00Z') + step * DAY;
		if (new Date(ms).getUTCFullYear() !== year) return;
		hovered = null;
		focusKey = selected = keyOf(ms);
		await tick();
		gridEl.querySelector<HTMLButtonElement>(`[data-day="${focusKey}"]`)?.focus();
	}

	// Aktuelles Jahr: ans Ende (heute) scrollen, damit die letzten Wochen sichtbar sind
	let scroller: HTMLDivElement;
	onMount(() => {
		if (todayKey.startsWith(String(year))) {
			const el = scroller.querySelector<HTMLElement>(`[data-day="${todayKey}"]`);
			if (el) scroller.scrollLeft = Math.max(0, el.offsetLeft - scroller.clientWidth + 60);
		}
	});
</script>

<section class="card cal">
	<div class="cal-head">
		<h2 class="section-title">Kalender {year}</h2>
		<span class="sum">{summary.active} {summary.active === 1 ? 'Tag' : 'Tage'} unterwegs</span>
	</div>

	<div class="scroll" bind:this={scroller}>
		<div class="frame">
			<div class="months" style="grid-template-columns: repeat({grid.weeks.length}, var(--cell));">
				{#each grid.months as m (m.label)}<span style="grid-column: {m.col + 1}">{m.label}</span>{/each}
			</div>
			<div class="body" role="presentation" onmouseleave={() => (hovered = null)}>
				<div class="wd" aria-hidden="true"><span>Mo</span><span></span><span>Mi</span><span></span><span>Fr</span><span></span><span></span></div>
				<div class="grid" bind:this={gridEl} role="grid" aria-label="Fahrten pro Tag im Jahr {year}">
					{#each grid.weeks as w, wi (wi)}
						<div class="week" role="row">
							{#each w as d (d.key)}
								{#if d.inYear}
									<button
										type="button"
										role="gridcell"
										class="day l{level(d.n)}"
										class:sel={selected === d.key}
										class:today={d.key === todayKey}
										data-day={d.key}
										tabindex={d.key === defaultFocus ? 0 : -1}
										aria-label="{labelOf(d.key)}: {tripsWord(d.n)}"
										aria-selected={selected === d.key}
										onclick={() => {
											hovered = null;
											selected = selected === d.key ? null : (focusKey = d.key);
										}}
										onmouseenter={() => (hovered = d.key)}
										onkeydown={(e) => move(e, d.key)}
									></button>
								{:else}
									<span class="day out"></span>
								{/if}
							{/each}
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>

	<div class="legend" aria-hidden="true">
		<span>weniger</span>
		<i class="day l0"></i><i class="day l1"></i><i class="day l2"></i><i class="day l3"></i><i class="day l4"></i>
		<span>mehr</span>
		<span class="lk">1 · 2–3 · 4–5 · 6+ Fahrten</span>
	</div>

	<div class="detail" aria-live="polite">
		{#if shown}
			<strong>{labelOf(shown)}</strong>
			<span class="dsub">{tripsWord(shownTrips.length)}{#if shownTrips.length}{' '}· {kmLabel(shownTrips.reduce((a, t) => a + t.km, 0))}{/if}</span>
			{#if shownTrips.length}
				<ul>
					{#each shownTrips as t (t.id)}
						<li>
							<a href="/fahrten/{t.id}">
								<span class="dt">{hm(t.depActual ?? t.depScheduled)}</span>
								<LineBadge line={t.line} category={t.category} />
								<span class="dr">{t.from} → {t.to}</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{:else}
			<span class="dsub">
				Tippe auf einen Tag, um seine Fahrten zu sehen.{#if summary.best}{' '}Meiste Fahrten: {summary.best} am {labelOf(summary.bestKey)}.{/if}{#if summary.longest > 1}{' '}Längste Serie: {summary.longest} Tage am Stück.{/if}
			</span>
		{/if}
	</div>
</section>

<style>
	.cal {
		--cell: 12px;
		--gap: 3px;
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.cal-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.sum {
		color: var(--fg2);
		font-size: 13px;
	}
	.scroll {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		padding-bottom: 4px;
		scrollbar-width: thin;
	}
	.frame {
		display: inline-flex;
		flex-direction: column;
		gap: 4px;
	}
	.months {
		display: grid;
		column-gap: var(--gap);
		margin-left: calc(22px + var(--gap));
		font-size: 11px;
		color: var(--fg2);
		height: 14px;
	}
	.months span {
		white-space: nowrap;
	}
	.body {
		display: flex;
		gap: var(--gap);
	}
	.wd {
		display: grid;
		grid-template-rows: repeat(7, var(--cell));
		row-gap: var(--gap);
		width: 22px;
		font-size: 10px;
		color: var(--fg2);
		line-height: var(--cell);
		position: sticky;
		left: 0;
		background: var(--card);
		z-index: 1;
	}
	.grid {
		display: flex;
		gap: var(--gap);
	}
	.week {
		display: grid;
		grid-template-rows: repeat(7, var(--cell));
		row-gap: var(--gap);
	}
	.day {
		width: var(--cell);
		height: var(--cell);
		border-radius: 3px;
		border: 0;
		padding: 0;
		display: block;
		background: var(--cal-0);
	}
	button.day {
		cursor: pointer;
		position: relative;
	}
	/* größere Trefferfläche für Finger, ohne das Raster zu verändern */
	button.day::after {
		content: '';
		position: absolute;
		inset: -2px;
	}
	.day.out {
		background: transparent;
	}
	.l1 {
		background: var(--cal-1);
	}
	.l2 {
		background: var(--cal-2);
	}
	.l3 {
		background: var(--cal-3);
	}
	.l4 {
		background: var(--cal-4);
	}
	.day.today {
		box-shadow: inset 0 0 0 1.5px var(--fg2);
	}
	.day.sel,
	button.day:focus-visible {
		outline: 2px solid var(--fg);
		outline-offset: 1px;
		z-index: 2;
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 3px;
		font-size: 11px;
		color: var(--fg2);
		flex-wrap: wrap;
	}
	.legend span {
		margin: 0 3px;
	}
	.legend .lk {
		margin-left: auto;
	}
	.detail {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: 40px;
		border-top: 1px solid var(--stroke);
		padding-top: 10px;
	}
	.detail strong {
		font-size: 14px;
	}
	.dsub {
		font-size: 13px;
		color: var(--fg2);
	}
	ul {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	li a {
		display: grid;
		grid-template-columns: 44px auto 1fr;
		align-items: center;
		gap: 10px;
		padding: 6px 0;
		min-height: 36px;
		color: inherit;
		text-decoration: none;
		font-size: 14px;
	}
	li + li a {
		border-top: 1px solid var(--stroke);
	}
	.dt {
		font-variant-numeric: tabular-nums;
		color: var(--fg2);
	}
	.dr {
		min-width: 0;
		overflow-wrap: break-word;
	}
</style>
