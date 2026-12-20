<script lang="ts">
	import { enhance } from '$app/forms';
	import TripForm from '#lib/components/TripForm.svelte';
	import { hm } from '#lib/lines.ts';

	let { data, form } = $props();
	// svelte-ignore state_referenced_locally
	let board = $state(data.board);
	// svelte-ignore state_referenced_locally
	let exit = $state(data.exit);
	const boardIdx = $derived(data.stops.findIndex((s) => s.key === board));
</script>

<svelte:head><title>Fahrt bearbeiten – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten/{data.id}" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Fahrt bearbeiten</h1>
</div>

{#if data.stops.length}
	<form method="POST" action="?/halte" class="card stops" use:enhance>
		<h2 class="section-title">Ein- und Ausstieg aus dem Fahrplan</h2>
		<p class="hint">Übernimmt Halte, Zeiten, Gleise und Strecke aus der Fahrplanauskunft.</p>
		<div class="grid">
			<div class="field">
				<label for="board">Einstieg</label>
				<select id="board" name="board" bind:value={board}>
					{#each data.stops as s, i (s.key)}
						{#if s.dep && i < data.stops.length - 1}<option value={s.key}>{hm(s.dep)} {s.name}</option>{/if}
					{/each}
				</select>
			</div>
			<div class="field">
				<label for="exit">Ausstieg</label>
				<select id="exit" name="exit" bind:value={exit}>
					{#each data.stops as s, i (s.key)}
						{#if s.arr && i > boardIdx}<option value={s.key}>{hm(s.arr)} {s.name}</option>{/if}
					{/each}
				</select>
			</div>
		</div>
		{#if form?.message && !form.values}
			<div class="infobar error" role="alert"><span class="dot">!</span><span>{form.message}</span></div>
		{/if}
		<button class="btn" type="submit">Halte übernehmen</button>
	</form>
	<h2 class="section-title or">Oder alles von Hand ändern</h2>
{/if}

<TripForm action="?/speichern" values={form?.values ?? data.values} submitLabel="Änderungen speichern" error={form?.values ? form.message : null} />

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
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
	.stops {
		padding: 12px 14px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.stops .section-title {
		margin: 0;
	}
	.hint {
		margin: -6px 0 0;
		font-size: 12px;
		color: var(--fg2);
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}
	.or {
		margin: 4px 0 -6px;
	}
</style>
