<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Start – TrainTracking</title></svelte:head>

<header>
	<span class="brand">
		<span class="logo" aria-hidden="true">
			<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l-2-4M15 21l2-4" /></svg>
		</span>
		TrainTracking
	</span>
</header>

<h1>{data.greeting}, {data.user?.username}</h1>

<div class="infobar" role="status">
	<span class="dot" aria-hidden="true">i</span>
	<div>
		<strong>Nicht eingecheckt</strong>
		<small>Wähle eine Haltestelle, um Abfahrten zu sehen.</small>
	</div>
</div>

<div class="search" aria-disabled="true">
	<input type="search" placeholder="Bahnhof oder Haltestelle suchen" aria-label="Haltestelle suchen" disabled />
	<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
</div>

<section class="card placeholder">
	<h2>Bald hier</h2>
	<p>Haltestellen in der Nähe, Favoriten und Abfahrten folgen in Schritt 2.</p>
</section>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--fg2);
	}
	.logo {
		width: 18px;
		height: 18px;
		border-radius: 4px;
		background: var(--accent);
		color: var(--on-accent);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 44px;
		padding: 0 12px;
		border-radius: 6px;
		background: var(--ctrl);
		border: 1px solid var(--ctrl-stroke);
		border-bottom: 2px solid var(--accent);
		color: var(--fg2);
		opacity: 0.7;
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--fg);
		font: inherit;
		outline: none;
	}
	.placeholder {
		padding: 16px;
	}
	.placeholder p {
		margin: 6px 0 0;
		color: var(--fg2);
		font-size: 14px;
	}
</style>
