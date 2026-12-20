<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import NavBar from '#lib/components/NavBar.svelte';

	let { data, children } = $props();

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
