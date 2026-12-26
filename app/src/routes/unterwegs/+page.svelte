<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';
	import { invalidateAll } from '$app/navigation';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import TimeCell from '#lib/components/TimeCell.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import RouteMap, { type MapMarker } from '#lib/components/RouteMap.svelte';
	import { decodePolyline } from '#lib/polyline.ts';
	import { makePositioner } from '#lib/position.ts';
	import { lineStyle } from '#lib/lines.ts';
	import { atStop, duration, hm, trackLabel } from '#lib/lines.ts';

	let { data, form } = $props();

	const c = $derived(data.checkin);
	const cat = $derived(c.category);
	const t = (iso: string | null) => (iso ? Date.parse(iso) : NaN);

	// Uhr für Fortschritt und Restzeit, läuft im Browser weiter.
	let now = $state(Date.now());
	onMount(() => {
		const tick = setInterval(() => (now = Date.now()), 15_000);
		// Alle 30 Sekunden neu laden (der Server holt dabei die Echtzeit) und sofort, wenn die App wieder sichtbar wird
		const reload = () => {
			now = Date.now();
			if (document.visibilityState === 'visible') void refreshNow();
		};
		const refresh = setInterval(reload, 30_000);
		document.addEventListener('visibilitychange', reload);
		window.addEventListener('pageshow', reload);
		return () => {
			clearInterval(tick);
			clearInterval(refresh);
			document.removeEventListener('visibilitychange', reload);
			window.removeEventListener('pageshow', reload);
		};
	});

	let refreshing = $state(false);
	async function refreshNow() {
		if (refreshing) return;
		refreshing = true;
		try {
			await invalidateAll();
		} finally {
			refreshing = false;
		}
	}
	// Wie alt ist die Echtzeit?
	const rtAge = $derived(c.rt_at ? Math.max(0, Math.round((now - c.rt_at) / 60000)) : null);
	const rtLabel = $derived(rtAge === null ? 'noch nicht abgefragt' : rtAge === 0 ? 'gerade eben' : rtAge === 1 ? 'vor 1 Min.' : `vor ${rtAge} Min.`);

	const dep = $derived(t(c.dep_actual ?? c.dep_scheduled));
	const arr = $derived(t(c.arr_actual ?? c.arr_scheduled));
	const hasExit = $derived(!!c.to_stop_id);
	const progress = $derived(hasExit && arr > dep ? Math.min(1, Math.max(0, (now - dep) / (arr - dep))) : 0);

	// Halte ab dem Einstieg; „vorbei“, wenn die Abfahrt (bzw. Ankunft) vorüber ist.
	const route = $derived(data.boardIdx >= 0 ? data.stops.slice(data.boardIdx) : []);
	const lastIdx = $derived(data.exitIdx >= 0 ? data.exitIdx - data.boardIdx : route.length - 1);
	const passed = (s: (typeof route)[number]) => t(s.depActual ?? s.depScheduled ?? s.arrActual ?? s.arrScheduled) < now;
	const next = $derived(
		route.find((s, i) => i > 0 && i <= lastIdx && t(s.arrActual ?? s.arrScheduled) > now)
	);

	// Karte: Strecke bis zum Ausstieg, Halte als Punkte, ungefähre Position
	const shownStops = $derived(route.slice(0, lastIdx + 1));
	const shape = $derived(data.route ? decodePolyline(data.route) : []);
	const positioner = $derived(makePositioner(shownStops, shape));
	const pos = $derived(positioner(now));
	const mapLines = $derived(shape.length > 1 ? [{ points: shape, color: lineStyle(c.line, cat, data.lineColors).bg }] : []);
	const mapMarkers = $derived<MapMarker[]>([
		...shownStops.map((s, i) => ({
			at: [s.lat, s.lon] as [number, number],
			kind: (i === 0 || i === shownStops.length - 1 ? 'end' : 'stop') as MapMarker['kind'],
			label: s.name
		})),
		...(pos && now >= dep ? [{ at: pos, kind: 'pos' as const, label: 'Ungefähre Position' }] : [])
	]);
	let showMap = $state(true);

	const status = $derived.by(() => {
		if (now < dep) return `Abfahrt in ${duration(dep - now)}`;
		if (!hasExit) return 'Unterwegs';
		if (now < arr) return `Ankunft in ${duration(arr - now)}`;
		return `Angekommen · automatisches Auschecken um ${hm(new Date(arr + data.autoCheckoutMin * 60000).toISOString())}`;
	});

	// Abfahrt/Ankunft selbst erfassen
	let editing = $state<'dep' | 'arr' | null>(null);
	let manualOpen = $state(false);
	const manualSummary = $derived(
		[c.dep_manual && c.dep_actual ? `Abfahrt ${hm(c.dep_actual)}` : '', c.arr_manual && c.arr_actual ? `Ankunft ${hm(c.arr_actual)}` : '']
			.filter(Boolean)
			.join(' · ')
			.replace(/^(.)/, 'Selbst erfasst: $1')
	);
	const manualRows = $derived([
		{ which: 'dep' as const, label: 'Abfahrt', verb: 'abgefahren', manual: !!c.dep_manual, value: c.dep_actual, show: true },
		{ which: 'arr' as const, label: 'Ankunft', verb: 'angekommen', manual: !!c.arr_manual, value: c.arr_actual, show: hasExit }
	]);
	const afterTime = () => async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
		await update({ reset: false });
		if (result.type === 'success') editing = null;
	};

	let chooseOpen = $state(false);
	const showChooser = $derived(!hasExit || chooseOpen);
	const key = (s: { stopId: string; arrScheduled: string | null }) => JSON.stringify([s.stopId, s.arrScheduled]);

	// svelte-ignore state_referenced_locally
	let note = $state(c.note);
	let noteOpen = $state(false);

	// Anschlüsse am Ausstieg: ab 30 Minuten vor der Ankunft automatisch, vorher auf Wunsch
	type Conn = { tripId: string; stopId: string; line: string; number: string; category: string; direction: string; scheduled: string; actual: string; delayMin: number | null; track: string | null; trackChanged: boolean; cancelled: boolean; umstieg: number };
	let connOpen = $state(false);
	const connAuto = $derived(hasExit && Number.isFinite(arr) && now >= arr - 30 * 60000);
	const connShown = $derived(hasExit && (connAuto || connOpen));
	let conns = $state<Conn[] | null>(null);
	let connError = $state<string | null>(null);
	let connLoading = $state(false);
	let connFor = '';
	async function loadConns() {
		connLoading = true;
		try {
			const r = await fetch('/api/anschluss', { headers: { accept: 'application/json' } });
			const j = await r.json();
			conns = j.list ?? [];
			connError = j.error ?? null;
		} catch {
			connError = 'Anschlüsse konnten nicht geladen werden.';
		} finally {
			connLoading = false;
		}
	}
	$effect(() => {
		if (!connShown) return;
		// neu laden, wenn sich der Ausstieg ändert, sonst alle 90 Sekunden
		const k = `${c.to_stop_id}|${c.arr_scheduled}`;
		if (k !== connFor) {
			connFor = k;
			conns = null;
			loadConns();
		}
		const iv = setInterval(() => document.visibilityState === 'visible' && loadConns(), 90_000);
		return () => clearInterval(iv);
	});
	// Kurzliste: die zwei zuletzt verpassten und die nächsten 6 erreichbaren Abfahrten
	let connAll = $state(false);
	const connList = $derived.by(() => {
		if (!conns || connAll) return conns ?? [];
		const gone = conns.filter((d) => d.umstieg < 0).slice(-2);
		const ok = conns.filter((d) => d.umstieg >= 0).slice(0, 6);
		return [...gone, ...ok];
	});
	const umstiegLabel = (m: number) => (m < 0 ? 'schon weg' : m === 0 ? 'sofort' : `${m} Min.`);
	let switching = $state(false);

	function confirmUndo(e: Event) {
		if (!confirm('Check-in rückgängig machen? Die Fahrt wird nicht gespeichert.')) e.preventDefault();
	}
	const keepOpen = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		chooseOpen = false;
	};
</script>

<svelte:head><title>Unterwegs – TrainTracking</title></svelte:head>

<div class="head">
	<LineBadge line={c.line} category={cat} size="large" />
	<div class="title">
		<h1>{c.direction || c.line}</h1>
		<span class="sub"><OperatorIcon name={c.agency} />{[c.number, c.agency].filter(Boolean).join(' · ')}</span>
	</div>
</div>

{#if data.error}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{data.error} Angezeigt werden die zuletzt bekannten Zeiten.</span></div>
{/if}
{#if data.trip?.cancelled}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>Diese Fahrt fällt laut Echtzeitdaten aus.</span></div>
{/if}
{#if form?.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}
{#if page.url.searchParams.has('anschluss')}
	<div class="infobar success" role="status"><span class="dot" aria-hidden="true">✓</span><span>Umgestiegen. Die vorige Fahrt ist gespeichert{hasExit ? '' : ' – wähle jetzt deinen Ausstieg'}.</span></div>
{/if}
{#each data.newBadges as b (b.id)}
	<a class="infobar newplace" href="/sammlung"><span class="emo" aria-hidden="true">{b.icon}</span><div><strong>Neues Abzeichen</strong><small>{b.title}</small></div></a>
{/each}
{#if data.newFrom}
	<div class="infobar newplace" role="status">
		<span class="emo" aria-hidden="true">🎉</span>
		<div>
			<strong>{data.newFrom.rail ? 'Neuer Bahnhof!' : 'Neue Haltestelle!'}</strong>
			<small>{c.from_name} ist {data.newFrom.rail ? 'dein' : 'deine'} {data.newFrom.number}. {data.newFrom.rail ? 'Bahnhof' : 'Haltestelle'}.{#if data.newFrom.region}{' '}Zum ersten Mal in {data.newFrom.region}!{/if}</small>
		</div>
	</div>
{/if}

<section class="card journey">
	<div class="end">
		<TimeCell scheduled={c.dep_scheduled} actual={c.dep_actual} showPlan={false} />
		<span class="name">{c.from_name}</span>
		{#if c.dep_track}<span class="track" class:changed={c.dep_track_scheduled && c.dep_track !== c.dep_track_scheduled}>{trackLabel(c.dep_track, cat)}</span>{/if}
	</div>

	<div class="bar" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)}>
		<span class="fill" style="width:{progress * 100}%"></span>
		<span class="pos" style="left:{progress * 100}%"></span>
	</div>

	<div class="end">
		{#if hasExit}
			<TimeCell scheduled={c.arr_scheduled} actual={c.arr_actual} showPlan={false} />
			<span class="name">{c.to_name}</span>
			{#if c.arr_track}<span class="track exit" class:changed={c.arr_track_scheduled && c.arr_track !== c.arr_track_scheduled}>{trackLabel(c.arr_track, cat)}</span>{/if}
		{:else}
			<span class="time-ph">–</span>
			<span class="name muted">Ausstieg noch nicht gewählt</span>
		{/if}
	</div>

	<div class="status">
		<strong>{status}</strong>
		{#if next && now >= dep}
			<span>Nächster Halt: {[next.name, hm(next.arrActual ?? next.arrScheduled), trackLabel(next.track, cat)].filter(Boolean).join(' · ')}</span>
		{/if}
		{#if hasExit && c.arr_track}
			<span>Ausstieg {atStop(cat) ? 'an' : 'auf'} {trackLabel(c.arr_track, cat)}</span>
		{/if}
	</div>
	<div class="rt">
		<span class:stale={rtAge !== null && rtAge >= 5}>Echtzeit: {rtLabel}</span>
		<button class="rtbtn" type="button" onclick={refreshNow} disabled={refreshing} aria-label="Echtzeit jetzt aktualisieren">
			<svg class:spin={refreshing} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
			{refreshing ? 'Lädt …' : 'Aktualisieren'}
		</button>
	</div>
	<button class="mtoggle" type="button" aria-expanded={manualOpen} aria-controls="manual" onclick={() => (manualOpen = !manualOpen)}>
		<svg class:open={manualOpen} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
		{manualSummary || 'Zeit selbst erfassen'}
	</button>
	{#if manualOpen}
	<div class="manual" id="manual" aria-label="Zeiten selbst erfassen">
		{#each manualRows.filter((m) => m.show) as m (m.which)}
			<div class="mrow">
				<span class="mlabel">{m.label}</span>
				{#if editing === m.which}
					<form method="POST" action="?/zeit" use:enhance={afterTime} class="medit">
						<input type="hidden" name="which" value={m.which} />
						<input type="hidden" name="mode" value="zeit" />
						<input type="time" name="time" value={hm(m.value ?? new Date(now).toISOString())} required aria-label="{m.label} (Uhrzeit)" />
						<button class="btn primary mbtn" type="submit">Speichern</button>
						<button class="link" type="button" onclick={() => (editing = null)}>Abbrechen</button>
					</form>
				{:else if m.manual && m.value}
					<span class="mval">{hm(m.value)} <small class="mine">von dir</small></span>
					<span class="macts">
						<button class="link" type="button" onclick={() => (editing = m.which)}>Ändern</button>
						<form method="POST" action="?/zeit" use:enhance={afterTime}>
							<input type="hidden" name="which" value={m.which} />
							<button class="link" type="submit" name="mode" value="echtzeit" title="Wieder die Echtzeit verwenden">Echtzeit</button>
						</form>
					</span>
				{:else}
					<span class="macts">
						<form method="POST" action="?/zeit" use:enhance={afterTime}>
							<input type="hidden" name="which" value={m.which} />
							<button class="btn mbtn" type="submit" name="mode" value="jetzt">Jetzt {m.verb}</button>
						</form>
						<button class="link" type="button" onclick={() => (editing = m.which)}>Uhrzeit</button>
					</span>
				{/if}
			</div>
		{/each}
	</div>
	{/if}
</section>

{#if data.alerts.length}
	<section class="card alerts" aria-label="Hinweise zur Fahrt">
		{#each data.alerts as a (a.stopId + a.header + a.text)}
			<div class="alert" class:severe={a.severe}>
				<span class="adot" aria-hidden="true">!</span>
				<div class="atxt">
					{#if a.text || a.url}
						<details>
							<summary>{#if a.stopName}<small>{a.stopName}:</small> {/if}{a.header}</summary>
							{#if a.text}<p>{a.text}</p>{/if}
							{#if a.url}<a href={a.url} target="_blank" rel="noopener noreferrer">Mehr dazu</a>{/if}
						</details>
					{:else}
						<span>{#if a.stopName}<small>{a.stopName}:</small> {/if}{a.header}</span>
					{/if}
				</div>
			</div>
		{/each}
	</section>
{/if}

{#if data.newTo && hasExit}
	<div class="infobar newplace" role="status">
		<span class="emo" aria-hidden="true">✨</span>
		<div>
			<strong>Ziel ist neu für dich</strong>
			<small>{c.to_name} wird {data.newTo.rail ? 'dein' : 'deine'} {data.newTo.number}. {data.newTo.rail ? 'Bahnhof' : 'Haltestelle'}.{#if data.newTo.region}{' '}Zum ersten Mal in {data.newTo.region}!{/if}</small>
		</div>
	</div>
{/if}

{#if connShown}
	<section class="conns">
		<h2 class="section-title">Anschlüsse in {c.to_name}</h2>
		{#if connError}
			<div class="infobar error" role="alert"><span class="dot">!</span><span>{connError}</span></div>
		{/if}
		{#if conns === null}
			<div class="card cempty">{connLoading ? 'Lade Abfahrten …' : ''}</div>
		{:else if conns.length === 0 && !connError}
			<div class="card cempty">Keine Abfahrten in der Stunde nach deiner Ankunft.</div>
		{:else}
			<form method="POST" action="?/anschluss" class="card clist" use:enhance={() => { switching = true; return async ({ update }) => { await update(); switching = false; }; }}>
				{#each connList as d (d.tripId + d.scheduled)}
					{@const gone = d.umstieg < 0 || d.cancelled}
					<button class="crow" class:gone class:tight={!gone && d.umstieg <= 3} type="submit" name="pick" value={JSON.stringify([d.tripId, d.stopId, d.scheduled])} disabled={gone || switching}
						aria-label="In {d.line} nach {d.direction} um {hm(d.actual)} einchecken">
						<TimeCell scheduled={d.scheduled} actual={d.delayMin === null ? null : d.actual} showPlan={false} />
						<LineBadge line={d.line} category={d.category} />
						<span class="cdir">{d.direction}{#if d.cancelled}<small class="cx">fällt aus</small>{/if}</span>
						<span class="cside">
							{#if d.track}<span class="ctrack" class:changed={d.trackChanged}>{trackLabel(d.track, d.category)}</span>{/if}
							<small>{umstiegLabel(d.umstieg)}</small>
						</span>
					</button>
				{/each}
			</form>
			{#if conns.length > connList.length || connAll}
				<button class="btn connbtn" type="button" onclick={() => (connAll = !connAll)}>{connAll ? 'Weniger anzeigen' : `Alle ${conns.length} Abfahrten anzeigen`}</button>
			{/if}
			<p class="chint">Ein Tipp beendet diese Fahrt am Ausstieg und checkt dich in den Anschluss ein. Umstiegszeit mit Echtzeit, ohne Fußweg.</p>
		{/if}
	</section>
{:else if hasExit}
	<button class="btn connbtn" type="button" onclick={() => (connOpen = true)}>Anschlüsse in {c.to_name} anzeigen</button>
{/if}

{#if mapLines.length}
	<section class="mapsec">
		<div class="row-head">
			<h2 class="section-title">Karte</h2>
			<button class="link" type="button" onclick={() => (showMap = !showMap)}>{showMap ? 'Ausblenden' : 'Einblenden'}</button>
		</div>
		{#if showMap}
			<RouteMap lines={mapLines} markers={mapMarkers} height={240} fitKey={`${c.id}:${c.to_stop_id ?? ''}`} />
			<p class="hint">Position geschätzt aus Fahrplan und Echtzeit, nicht per GPS.</p>
		{/if}
	</section>
{/if}

<div class="buttons">
	<form method="POST" action="?/auschecken" use:enhance>
		<button class="btn primary" type="submit" disabled={!hasExit} title={hasExit ? undefined : 'Erst den Ausstieg wählen'}>Auschecken</button>
	</form>
	<form method="POST" action="?/rueckgaengig" use:enhance>
		<button class="btn danger" type="submit" onclick={confirmUndo}>Rückgängig</button>
	</form>
</div>
<p class="hint">
	„Auschecken“ speichert die Fahrt. „Rückgängig“ verwirft den Check-in. Nach der Ankunft checkt die App nach {data.autoCheckoutMin} Minuten automatisch aus.
</p>

<section>
	<div class="row-head">
		<h2 class="section-title">{showChooser ? 'Ausstieg wählen' : 'Halte'}</h2>
		{#if hasExit}
			<button class="link" type="button" onclick={() => (chooseOpen = !chooseOpen)}>{chooseOpen ? 'Fertig' : 'Ausstieg ändern'}</button>
		{/if}
	</div>
	<form method="POST" action="?/ziel" use:enhance={keepOpen} class="card list">
		{#each route as s, i (key(s) + i)}
			{@const isExit = i === lastIdx && hasExit}
			{@const after = !showChooser && i > lastIdx}
			{@const selectable = showChooser && i > 0 && !s.cancelled && !s.noExit}
			{#snippet inner()}
				<span class="dotline" class:first={i === 0} class:last={i === route.length - 1} class:exit={isExit && !showChooser} class:after>
					<i class:done={passed(s) && !after} class:exit={isExit}></i>
				</span>
				<TimeCell scheduled={i === 0 ? s.depScheduled : s.arrScheduled} actual={i === 0 ? s.depActual : s.arrActual} cancelled={s.cancelled} showPlan={false} />
				<span class="name" class:muted={after || (passed(s) && !isExit)}>{s.name}{#if isExit}<small class="tag">Ausstieg</small>{/if}{#if s.noExit && showChooser && i > 0}<small> · kein Ausstieg</small>{/if}</span>
				{#if s.track}<span class="track" class:changed={s.trackScheduled && s.track !== s.trackScheduled}>{trackLabel(s.track, cat)}</span>{/if}
			{/snippet}
			{#if selectable}
				<button class="stop" class:chosen={isExit} type="submit" name="ziel" value={key(s)}>{@render inner()}</button>
			{:else}
				<div class="stop" class:after>{@render inner()}</div>
			{/if}
		{/each}
	</form>
</section>

<section>
	{#if noteOpen || c.note}
		<form method="POST" action="?/notiz" class="note" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<label class="section-title" for="notiz">Notiz</label>
			<textarea id="notiz" name="notiz" rows="3" maxlength="1000" bind:value={note} placeholder="z. B. Wagen 5, Platz 42"></textarea>
			<div class="note-actions">
				{#if form?.saved === 'notiz'}<span class="saved">Gespeichert</span>{/if}
				<button class="btn" type="submit">Notiz speichern</button>
			</div>
		</form>
	{:else}
		<button class="btn" type="button" onclick={() => (noteOpen = true)}>Notiz hinzufügen</button>
	{/if}
</section>

<p class="muted small">Stand {hm(data.fetchedAt)} · aktualisiert sich jede Minute</p>
<Attribution />

<style>
	.mtoggle {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		margin: -12px 0 -6px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--fg2);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.mtoggle svg {
		transition: transform 0.15s;
	}
	.mtoggle svg.open {
		transform: rotate(90deg);
	}
	.manual {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: -6px;
	}
	.mrow {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 10px;
		min-height: 36px;
		font-size: 14px;
	}
	.mlabel {
		width: 58px;
		flex: none;
		color: var(--fg2);
		font-size: 13px;
	}
	.mval {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.mine {
		margin-left: 4px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--subtle);
		color: var(--fg2);
		font-size: 11px;
		font-weight: 600;
	}
	.macts,
	.medit {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin-left: auto;
	}
	.mbtn {
		height: 36px;
		padding: 0 12px;
	}
	.macts .link,
	.medit .link {
		min-height: 36px;
		padding: 0;
	}
	.medit input[type='time'] {
		height: 34px;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
	}
	.alerts {
		padding: 4px 0;
	}
	.alert {
		display: flex;
		gap: 10px;
		padding: 10px 14px;
		font-size: 14px;
	}
	.alert + .alert {
		border-top: 1px solid var(--stroke);
	}
	.adot {
		flex: none;
		width: 18px;
		height: 18px;
		margin-top: 1px;
		border-radius: 50%;
		background: var(--fg2);
		color: var(--bg);
		font-size: 12px;
		font-weight: 700;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.alert.severe .adot {
		background: var(--critical);
	}
	.alert.severe summary,
	.alert.severe .atxt > span {
		color: var(--critical);
	}
	.atxt {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.atxt small {
		color: var(--fg2);
		font-size: 13px;
	}
	summary {
		cursor: pointer;
	}
	.atxt p {
		margin: 6px 0 0;
		color: var(--fg2);
		font-size: 13px;
		white-space: pre-line;
	}
	.atxt a {
		display: inline-block;
		margin-top: 4px;
		font-size: 13px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title h1 {
		font-size: 22px;
		overflow-wrap: anywhere;
	}
	.sub {
		font-size: 12px;
		color: var(--fg2);
	}
	.rt {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 12px;
		color: var(--fg2);
		border-top: 1px solid var(--stroke);
		padding-top: 6px;
	}
	.rt .stale {
		color: var(--caution);
		font-weight: 600;
	}
	.rtbtn {
		all: unset;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		cursor: pointer;
		color: var(--accent);
		font-weight: 600;
	}
	.rtbtn:focus-visible {
		outline: 2px solid var(--accent);
	}
	.rtbtn:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.spin {
		animation: spin 0.9s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
	.journey {
		padding: 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.time-ph {
		width: 74px;
		color: var(--fg2);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	.list .name {
		font-weight: 400;
	}
	.name small {
		color: var(--fg2);
		font-weight: 400;
	}
	.tag {
		margin-left: 8px;
		padding: 1px 6px;
		border-radius: var(--radius-xs);
		background: var(--accent);
		color: var(--on-accent) !important;
		font-size: 11px;
		font-weight: 600 !important;
	}
	.track {
		flex: none;
		font-size: 12px;
		color: var(--fg2);
	}
	.track.exit {
		color: var(--fg);
		font-weight: 600;
		font-size: 14px;
	}
	.track.changed {
		color: var(--caution);
		font-weight: 600;
	}
	.bar {
		position: relative;
		height: 4px;
		border-radius: 2px;
		background: var(--subtle);
		margin: 2px 6px;
	}
	.fill {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 2px;
		background: var(--accent);
	}
	.pos {
		position: absolute;
		top: 50%;
		width: 12px;
		height: 12px;
		border-radius: var(--radius-sm);
		background: var(--accent);
		border: 2px solid var(--card);
		transform: translate(-50%, -50%);
	}
	.status {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: 10px;
		border-top: 1px solid var(--stroke);
		font-size: 14px;
	}
	.status span {
		color: var(--fg2);
	}
	.buttons {
		display: flex;
		gap: 8px;
	}
	.buttons form {
		flex: 1;
		display: flex;
	}
	.buttons .btn {
		flex: 1;
	}
	.hint {
		margin: -8px 0 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.mapsec {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.mapsec .hint {
		margin: 0;
	}
	.row-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	.link {
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		font-size: 14px;
		cursor: pointer;
		min-height: 44px;
	}
	.list {
		padding: 4px;
		display: flex;
		flex-direction: column;
	}
	.stop {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 10px;
		min-height: 46px;
		border-radius: var(--radius-sm);
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		width: 100%;
	}
	button.stop {
		cursor: pointer;
	}
	button.stop:hover {
		background: var(--subtle);
	}
	button.stop.chosen {
		background: var(--info-bg);
	}
	.dotline {
		position: relative;
		width: 12px;
		align-self: stretch;
		flex: none;
	}
	.dotline::before {
		content: '';
		position: absolute;
		left: 5px;
		top: 0;
		bottom: 0;
		width: 2px;
		background: var(--ctrl-stroke);
	}
	.dotline.first::before {
		top: 50%;
	}
	.dotline.last::before {
		bottom: 50%;
	}
	/* Nach dem Ausstieg fährt der Zug ohne dich weiter: Linie gestrichelt, Halte zurückhaltend */
	.dotline.after::before {
		background: repeating-linear-gradient(to bottom, var(--ctrl-stroke) 0 4px, transparent 4px 8px);
	}
	.dotline.exit:not(.last)::before {
		background: linear-gradient(var(--ctrl-stroke), var(--ctrl-stroke)) top / 100% 50% no-repeat,
			repeating-linear-gradient(to bottom, var(--ctrl-stroke) 0 4px, transparent 4px 8px);
	}
	.stop.after :global(.time) {
		opacity: 0.65;
	}
	.dotline i {
		position: absolute;
		left: 1px;
		top: 50%;
		width: 10px;
		height: 10px;
		border-radius: 5px;
		transform: translateY(-50%);
		background: var(--card);
		border: 2px solid var(--fg2);
		box-sizing: border-box;
	}
	.dotline i.done {
		background: var(--accent);
		border-color: var(--accent);
	}
	.dotline i.exit {
		border-color: var(--accent);
		width: 12px;
		height: 12px;
		left: 0;
		border-width: 3px;
	}
	.muted {
		color: var(--fg2);
	}
	.note {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	textarea {
		padding: 10px 12px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--ctrl-stroke);
		border-bottom: 2px solid var(--fg2);
		background: var(--ctrl);
		color: var(--fg);
		font: inherit;
		resize: vertical;
	}
	textarea:focus {
		outline: none;
		border-bottom-color: var(--accent);
	}
	.note-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
	}
	.saved {
		font-size: 13px;
		color: var(--success);
	}
	.small {
		font-size: 12px;
		text-align: center;
		margin: 0;
	}
	.emo {
		font-size: 22px;
		line-height: 1;
		width: 28px;
		flex: none;
		text-align: center;
	}
	a.newplace {
		color: inherit;
		text-decoration: none;
	}
	.newplace small {
		display: block;
	}
	.conns {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.cempty {
		padding: 14px;
		color: var(--fg2);
		min-height: 20px;
	}
	.clist {
		padding: 4px 0;
		display: flex;
		flex-direction: column;
	}
	.crow {
		all: unset;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: 52px auto 1fr auto;
		align-items: center;
		gap: 10px;
		padding: 10px 14px;
		min-height: 52px;
		cursor: pointer;
		width: 100%;
	}
	.crow + .crow {
		border-top: 1px solid var(--stroke);
	}
	.crow:hover:not(:disabled) {
		background: var(--subtle);
	}
	.crow:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.crow.gone {
		opacity: 0.45;
		cursor: default;
	}
	.cdir {
		min-width: 0;
		overflow-wrap: break-word;
		font-size: 14px;
	}
	.cx {
		display: block;
		color: var(--critical);
		font-size: 12px;
	}
	.cside {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		font-size: 13px;
	}
	.cside small {
		color: var(--fg2);
		font-size: 12px;
		white-space: nowrap;
	}
	.tight .cside small {
		color: var(--caution);
		font-weight: 600;
	}
	.ctrack {
		font-weight: 600;
		white-space: nowrap;
	}
	.ctrack.changed {
		color: var(--critical);
	}
	.chint {
		margin: 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.connbtn {
		align-self: flex-start;
	}
</style>
