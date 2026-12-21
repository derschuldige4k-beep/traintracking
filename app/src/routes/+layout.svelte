<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import NavBar from '#lib/components/NavBar.svelte';

	let { data, children } = $props();

	// Wer die App länger als 20 Sekunden verlassen hatte, sieht beim Zurückkommen gleich frische Daten
	// (laufende Fahrt, Verspätungen). „Unterwegs“ lädt zusätzlich selbst alle 30 Sekunden.
	onMount(() => {
		let hiddenAt = 0;
		const onVis = () => {
			if (document.visibilityState === 'hidden') hiddenAt = Date.now();
			else if (hiddenAt && Date.now() - hiddenAt > 20_000 && data.user && page.url.pathname !== '/unterwegs') void invalidateAll();
		};
		document.addEventListener('visibilitychange', onVis);
		return () => document.removeEventListener('visibilitychange', onVis);
	});

	$effect(() => {
		document.documentElement.dataset.theme = data.theme;
		document.documentElement.dataset.skin = data.skin;
	});
</script>

<div class="shell" class:with-nav={!!data.user}>
	<main>
		{@render children()}
	</main>
</div>

{#if data.user}
	<NavBar current={page.url.pathname} />
{/if}

<style>
	.shell {
		max-width: 640px;
		margin: 0 auto;
		min-height: 100vh;
	}
	main {
		padding: 18px 16px 24px;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.with-nav main {
		padding-bottom: calc(96px + env(safe-area-inset-bottom));
	}
</style>
