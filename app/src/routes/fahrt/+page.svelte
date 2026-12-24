<script lang="ts">
	import { enhance } from '$app/forms';
	import OperatorIcon from '#lib/components/OperatorIcon.svelte';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import TimeCell from '#lib/components/TimeCell.svelte';
	import Attribution from '#lib/components/Attribution.svelte';
	import { trackLabel } from '#lib/lines.ts';

	let { data, form } = $props();

	const board = $derived(data.trip && data.boardIdx >= 0 ? data.trip.stops[data.boardIdx] : null);
	const later = $derived(data.trip && data.boardIdx >= 0 ? data.trip.stops.slice(data.boardIdx + 1) : []);

	// svelte-ignore state_referenced_locally
	let ziel = $state<string>(data.zielKey ?? '');
	let busy = $state(false);
	const zielStop = $derived(later.find((s) => key(s) === ziel));
	const zielName = $derived(zielStop?.name);
	// Schon angekommen? Dann wird die Fahrt direkt gespeichert statt eingecheckt.
	const past = $derived(!!zielStop?.arrScheduled && Date.parse(zielStop.arrActual ?? zielStop.arrScheduled) < Date.now());
	const key = (s: { stopId: string; arrScheduled: string | null }) => JSON.stringify([s.stopId, s.arrScheduled]);

	function back() {
		if (history.length > 1) history.back();
		else location.href = '/';
	}
</script>

<svelte:head><title>Einchecken – TrainTracking</title></svelte:head>

<div class="head">
	<button class="iconbtn" type="button" aria-label="Zurück" onclick={back}>
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</button>
	{#if data.trip}
		<div class="title">
			<div class="line"><LineBadge line={data.trip.line} category={data.trip.category} size="large" /><h1>{data.trip.direction}</h1></div>
			<span class="sub"><OperatorIcon name={data.trip.agency} />{[data.trip.number, data.trip.agency].filter(Boolean).join(' · ')}</span>
		</div>
	{:else}
		<h1>Fahrt</h1>
	{/if}
</div>

{#if data.active}
	<div class="infobar" role="status">
		<span class="dot" aria-hidden="true">i</span>
		<div>
			<strong>Du bist noch eingecheckt</strong>
			<small>{data.active.line} nach {data.active.direction}. <a href="/unterwegs">Zur laufenden Fahrt</a></small>
		</div>
	</div>
{/if}

{#if data.error}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{data.error}</span></div>
{/if}
{#if form?.message}
	<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
{/if}

{#if board}
	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<input type="hidden" name="trip" value={data.query.t} />
		<input type="hidden" name="stop" value={data.query.s} />
		<input type="hidden" name="time" value={data.query.time} />
		{#if data.plan && /^\d+$/.test(data.plan)}<input type="hidden" name="plan" value={data.plan} />{/if}

		<h2 class="section-title">Einstieg</h2>
		<div class="card stop board">
			<TimeCell scheduled={board.depScheduled} actual={board.depActual} cancelled={board.cancelled} showPlan={false} />
			<span class="name">{board.name}</span>
			{#if board.track}<span class="track" class:changed={board.trackScheduled && board.track !== board.trackScheduled}>{trackLabel(board.track, data.trip!.category)}</span>{/if}
		</div>

		<h2 class="section-title">Ausstieg <span class="opt">{board.depScheduled && Date.parse(board.depActual ?? board.depScheduled) < Date.now() ? '(bei vergangenen Fahrten: Ausstieg wählen zum Nachtragen)' : '(optional, auch später möglich)'}</span></h2>
		<div class="card list" role="radiogroup" aria-label="Ausstieg">
			{#each later as s (key(s))}
				{@const disabled = s.cancelled || s.noExit}
				<label class="stop" class:disabled class:chosen={ziel === key(s)}>
					<input type="radio" name="ziel" value={key(s)} bind:group={ziel} {disabled} />
					<TimeCell scheduled={s.arrScheduled} actual={s.arrActual} cancelled={s.cancelled} showPlan={false} />
					<span class="name">{s.name}{#if s.noExit && !s.cancelled}<small> · kein Ausstieg</small>{/if}</span>
					{#if s.track}<span class="track" class:changed={s.trackScheduled && s.track !== s.trackScheduled}>{trackLabel(s.track, data.trip!.category)}</span>{/if}
				</label>
			{/each}
		</div>

		<div class="actions">
			{#if past}
				<button class="btn primary" type="submit" name="modus" value="nachtragen" disabled={busy}>
					{busy ? 'Speichere …' : `Fahrt nachtragen bis ${zielName}`}
				</button>
			{:else}
				<button class="btn primary" type="submit" disabled={busy || !!data.active || board.cancelled}>
					{busy ? 'Checke ein …' : zielName ? `Einchecken bis ${zielName}` : 'Einchecken'}
				</button>
			{/if}
		</div>
	</form>
{/if}

<Attribution />

<style>
	.head {
		display: flex;
		align-items: flex-start;
		gap: 8px;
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
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-top: 6px;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.line h1 {
		font-size: 22px;
		overflow-wrap: anywhere;
	}
	.sub {
		font-size: 12px;
		color: var(--fg2);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.section-title {
		margin: 10px 0 0;
	}
	.opt {
		font-weight: 400;
		color: var(--fg2);
		font-size: 12px;
	}
	.list {
		padding: 4px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.stop {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 10px;
		min-height: 44px;
		border-radius: var(--radius-sm);
	}
	.board {
		padding: 10px 14px;
	}
	label.stop {
		cursor: pointer;
	}
	label.stop:hover {
		background: var(--subtle);
	}
	label.stop.chosen {
		background: var(--info-bg);
	}
	label.stop.disabled {
		cursor: default;
		color: var(--fg2);
	}
	label.stop input {
		accent-color: var(--accent);
		width: 18px;
		height: 18px;
		margin: 0;
		flex: none;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.name small {
		color: var(--fg2);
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
	.actions {
		position: sticky;
		bottom: calc(84px + env(safe-area-inset-bottom));
		display: flex;
		padding-top: 8px;
	}
	.actions .btn {
		flex: 1;
		box-shadow: var(--shadow);
	}
</style>
