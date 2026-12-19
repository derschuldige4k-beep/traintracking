<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, subtitle, children }: { title: string; subtitle?: string; children: Snippet } = $props();
</script>

<div class="wrap">
	<div class="brand">
		<span class="logo" aria-hidden="true">
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l-2-4M15 21l2-4" /></svg>
		</span>
		TrainTracking
	</div>
	<div class="card box">
		<h1>{title}</h1>
		{#if subtitle}<p class="sub">{subtitle}</p>{/if}
		{@render children()}
	</div>
</div>

<style>
	.wrap {
		min-height: calc(100vh - 42px);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 16px;
		max-width: 420px;
		width: 100%;
		margin: 0 auto;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 14px;
		color: var(--fg2);
	}
	.logo {
		width: 30px;
		height: 30px;
		border-radius: 7px;
		background: var(--accent);
		color: var(--on-accent);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.box {
		padding: 24px 20px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.sub {
		margin: -8px 0 0;
		color: var(--fg2);
		font-size: 14px;
	}
</style>
