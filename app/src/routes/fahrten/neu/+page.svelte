<script lang="ts">
	import TripForm from '#lib/components/TripForm.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Fahrt nachtragen – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Fahrt nachtragen</h1>
</div>

<div class="infobar" role="note">
	<span class="dot" aria-hidden="true">i</span>
	<div>
		<strong>Schneller über den Fahrplan</strong>
		<small>Für Fahrten der letzten Tage: auf der <a href="/">Startseite</a> die Haltestelle suchen, oben die Uhrzeit wählen, Fahrt antippen und den Ausstieg wählen. Dann werden Zeiten, Gleise und Strecke automatisch übernommen.</small>
	</div>
</div>

<h2 class="section-title">Von Hand eintragen</h2>
<TripForm values={form?.values ?? data.values} submitLabel="Fahrt speichern" error={form?.message ?? null} />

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
	.section-title {
		margin: 0 0 -6px;
	}
</style>
