<script lang="ts">
	let { kind }: { kind: 'zug' | 'bus' } = $props();
</script>

<span class="icon" aria-hidden="true">
	<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
		{#if kind === 'zug'}
			<rect x="6" y="2.5" width="12" height="15" rx="4" /><path d="M6 10h12" /><circle cx="9.5" cy="13.8" r=".9" fill="currentColor" /><circle cx="14.5" cy="13.8" r=".9" fill="currentColor" /><path d="M9 21l-1.5-3.5M15 21l1.5-3.5" />
		{:else}
			<rect x="3.5" y="4" width="17" height="12.5" rx="2" /><path d="M3.5 10.5h17M8 4v6.5M16 4v6.5" /><circle cx="7.5" cy="18.5" r="1.7" /><circle cx="16.5" cy="18.5" r="1.7" />
		{/if}
	</svg>
</span>

<style>
	.icon {
		width: 34px;
		height: 34px;
		flex: none;
		border-radius: var(--radius-sm);
		background: var(--subtle);
		color: var(--accent);
		display: flex;
		align-items: center;
		justify-content: center;
	}
</style>
