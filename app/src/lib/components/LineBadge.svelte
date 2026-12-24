<script lang="ts">
	import { page } from '$app/state';
	import { lineStyle, type LineColors } from '#lib/lines.ts';
	let { line, category, size = 'normal' }: { line: string; category: string; size?: 'normal' | 'large' } = $props();
	const st = $derived(lineStyle(line, category, page.data.lineColors as LineColors | undefined));
</script>

<span class="badge" class:large={size === 'large'} style="background:{st.bg};color:{st.fg}">{line}</span>

<style>
	.badge {
		flex: none;
		min-width: 54px;
		max-width: 92px;
		height: 22px;
		padding: 0 6px;
		border-radius: var(--radius-xs);
		font-size: 12px;
		font-weight: 600;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.large {
		height: 28px;
		min-width: 64px;
		max-width: 140px;
		font-size: 14px;
		padding: 0 8px;
	}
</style>
