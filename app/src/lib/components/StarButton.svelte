<script lang="ts">
	let { active, label, onclick }: { active: boolean; label: string; onclick: () => void } = $props();
</script>

<button class="star" class:active type="button" aria-pressed={active} aria-label={active ? `${label} aus Favoriten entfernen` : `${label} als Favorit merken`} {onclick}>
	<svg width="20" height="20" viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
		<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
	</svg>
</button>

<style>
	.star {
		width: 44px;
		height: 44px;
		flex: none;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--fg2);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.star:hover {
		background: var(--subtle);
	}
	.star.active {
		color: var(--accent);
	}
</style>
