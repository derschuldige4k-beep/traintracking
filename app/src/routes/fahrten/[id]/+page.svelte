<script lang="ts">
	import { enhance } from '$app/forms';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import TimeCell from '#lib/components/TimeCell.svelte';
	import RouteMap, { type MapLine, type MapMarker } from '#lib/components/RouteMap.svelte';
	import { decodePolyline, type LatLon } from '#lib/polyline.ts';
	import { lineStyle } from '#lib/lines.ts';
	import { CATEGORIES, delayMin, duration, km, longDate, trackLabel } from '#lib/lines.ts';
	import { parseStops } from '#lib/via.ts';

	let { data, form } = $props();
	const t = $derived(data.trip);

	const dur = $derived.by(() => {
		const d = Date.parse(t.arr_actual ?? t.arr_scheduled ?? '') - Date.parse(t.dep_actual ?? t.dep_scheduled);
		return Number.isFinite(d) && d > 0 ? duration(d) : '–';
	});
	const arrDelay = $derived(delayMin(t.arr_scheduled, t.arr_actual));
	const via = $derived(parseStops(t.stops));
	let showVia = $state(false);
	const facts = $derived(
		[
			['Datum', longDate(t.dep_scheduled)],
			['Dauer', dur],
			['Strecke', t.distance_m ? `${km(t.distance_m / 1000)}${t.geometry ? '' : ' (Luftlinie zwischen Halten)'}` : '–'],
			['Ankunft', arrDelay === null ? 'keine tatsächliche Ankunftszeit (über „Bearbeiten“ nachtragen)' : arrDelay > 0 ? `${arrDelay} min verspätet` : 'pünktlich'],
			['Verkehrsmittel', CATEGORIES.find((c) => c.id === t.category)?.label ?? t.category],
			['Zugnummer', t.number],
			['Betreiber', t.agency],
			['Richtung', t.direction],
			['Erfasst', t.provider === 'travelynx' ? 'aus travelynx importiert' : t.provider === 'manuell' ? 'von Hand eingetragen' : t.checked_in_at === t.checked_out_at ? 'nachgetragen' : t.auto_checkout ? 'automatisch ausgecheckt' : 'ausgecheckt']
		].filter(([, v]) => v)
	);

	// Karte: Streckenverlauf, sonst Luftlinie zwischen Start und Ziel
	const ends = $derived<LatLon[] | null>(
		t.from_lat != null && t.from_lon != null && t.to_lat != null && t.to_lon != null ? [[t.from_lat, t.from_lon], [t.to_lat, t.to_lon]] : null
	);
	const mapLines = $derived<MapLine[]>(
		t.geometry ? [{ points: decodePolyline(t.geometry), color: lineStyle(t.line, t.category, data.lineColors).bg }] : ends ? [{ points: ends, color: lineStyle(t.line, t.category).bg, dashed: true }] : []
	);
	const mapMarkers = $derived<MapMarker[]>(
		ends ? [{ at: ends[0], kind: 'end', label: t.from_name }, { at: ends[1], kind: 'end', label: t.to_name ?? '' }] : []
	);

	// svelte-ignore state_referenced_locally
	let note = $state(data.trip.note);
	function confirmDelete(e: Event) {
		if (!confirm('Diese Fahrt endgültig löschen? Das lässt sich nicht rückgängig machen.')) e.preventDefault();
	}
	function back() {
		if (history.length > 1) history.back();
		else location.href = '/fahrten';
	}
</script>

<svelte:head><title>{t.line} {t.from_name} → {t.to_name} – TrainTracking</title></svelte:head>

<div class="head">
	<button class="iconbtn" type="button" aria-label="Zurück" onclick={back}>
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</button>
	<LineBadge line={t.line} category={t.category} size="large" />
	<h1>{t.to_name}</h1>
	<a class="btn edit" href="/fahrten/{t.id}/bearbeiten">Bearbeiten</a>
</div>

{#if data.saved}
	<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>Fahrt gespeichert.</span></div>
{/if}
{#if form?.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}

<section class="card journey">
	<div class="end">
		<TimeCell scheduled={t.dep_scheduled} actual={t.dep_actual} showPlan={false} />
		<span class="name">{t.from_name}</span>
		{#if t.dep_track}<span class="track">{trackLabel(t.dep_track, t.category)}</span>{/if}
	</div>
	{#if via.length}
		<button class="via-toggle" type="button" aria-expanded={showVia} aria-controls="via" onclick={() => (showVia = !showVia)}>
			<span class="line" aria-hidden="true"></span>
			<span class="via-label">
				<svg class:open={showVia} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
				{via.length} {via.length === 1 ? 'Zwischenhalt' : 'Zwischenhalte'}
			</span>
		</button>
		{#if showVia}
			<ol class="via" id="via">
				{#each via as s, i (s.i + i)}
					<li class:cancelled={s.x}>
						<TimeCell scheduled={s.a ?? s.d} actual={s.a ? s.aa : s.da} cancelled={!!s.x} showPlan={false} />
						<span class="name">{s.n}</span>
						{#if s.t}<span class="track" class:changed={s.ts}>{trackLabel(s.t, t.category)}</span>{/if}
					</li>
				{/each}
			</ol>
		{/if}
	{:else}
		<span class="line" aria-hidden="true"></span>
	{/if}
	<div class="end">
		<TimeCell scheduled={t.arr_scheduled} actual={t.arr_actual} showPlan={false} />
		<span class="name">{t.to_name}</span>
		{#if t.arr_track}<span class="track">{trackLabel(t.arr_track, t.category)}</span>{/if}
	</div>
</section>

{#if data.claim && data.claim.status !== 'ignoriert'}
	<a class="infobar claim" href="/fahrten/entschaedigung#t{data.claim.id}">
		<span class="dot" aria-hidden="true">€</span>
		<div>
			<strong>{data.claim.status === 'offen' ? 'Entschädigung möglich' : data.claim.status === 'eingereicht' ? 'Entschädigung eingereicht' : 'Entschädigung erledigt'}</strong>
			<small>+{data.claim.delay} Min. bei Ankunft · Frist bis {new Date(data.claim.deadline).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })} · Angaben ansehen ›</small>
		</div>
	</a>
{/if}

{#if mapLines.length}
	<RouteMap lines={mapLines} markers={mapMarkers} height={220} fitKey={String(t.id)} />
{/if}

<dl class="card facts">
	{#each facts as [k, v] (k)}
		<dt>{k}</dt>
		<dd>{#if k === 'Betreiber'}<OperatorIcon name={v} />{/if}{v}</dd>
	{/each}
</dl>

<form method="POST" action="?/notiz" class="note" use:enhance={() => async ({ update }) => update({ reset: false })}>
	<label class="section-title" for="notiz">Notiz</label>
	<textarea id="notiz" name="notiz" rows="3" maxlength="1000" bind:value={note} placeholder="z. B. Wagen 5, Platz 42"></textarea>
	<div class="note-actions">
		{#if form?.saved}<span class="saved">Gespeichert</span>{/if}
		<button class="btn" type="submit">Notiz speichern</button>
	</div>
</form>

<form method="POST" action="?/loeschen" use:enhance>
	<button class="btn danger del" type="submit" onclick={confirmDelete}>Fahrt löschen</button>
</form>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.head h1 {
		flex: 1;
		min-width: 0;
		font-size: 22px;
		overflow-wrap: break-word;
		hyphens: auto;
	}
	.iconbtn {
		width: 44px;
		height: 44px;
		flex: none;
		border: 0;
		background: transparent;
		border-radius: var(--radius-sm);
		color: var(--fg);
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}
	.journey {
		padding: 14px;
		display: flex;
		flex-direction: column;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.line {
		width: 2px;
		height: 18px;
		margin: 4px 0 4px 20px;
		background: var(--ctrl-stroke);
		border-radius: 1px;
	}
	.name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.track {
		font-size: 13px;
		color: var(--fg2);
	}
	.track.changed {
		color: var(--caution, var(--fg));
		font-weight: 600;
	}
	.via-toggle {
		display: flex;
		align-items: center;
		gap: 0;
		min-height: 32px;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--fg2);
		font: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
	}
	.via-toggle .line {
		height: 26px;
		margin: 3px 0;
	}
	.via-label {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-left: 62px;
	}
	.via-label svg {
		transition: transform 0.15s;
	}
	.via-label svg.open {
		transform: rotate(90deg);
	}
	.via {
		list-style: none;
		margin: 0 0 8px;
		padding: 0;
	}
	.via li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 0;
		font-size: 14px;
	}
	.via li + li {
		border-top: 1px solid var(--stroke);
	}
	.via li .name {
		font-weight: 400;
	}
	.via li.cancelled .name {
		text-decoration: line-through;
		color: var(--fg2);
	}
	.facts {
		margin: 0;
		padding: 12px 14px;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 8px 16px;
		font-size: 14px;
	}
	dt {
		color: var(--fg2);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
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
	.claim {
		color: inherit;
		text-decoration: none;
	}
	.edit {
		flex: none;
		text-decoration: none;
		height: 36px;
	}
	.del {
		width: 100%;
	}
</style>
