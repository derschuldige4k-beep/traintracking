<script lang="ts">
	import { colorOf } from '#lib/lines.ts';
	let { line, category, size = 'normal' }: { line: string; category: string; size?: 'normal' | 'large' } = $props();
</script>

<span class="badge" class:large={size === 'large'} style="background:{colorOf(category)}">{line}</span>

<style>
	.badge {
		flex: none;
		min-width: 54px;
		max-width: 92px;
		height: 22px;
		padding: 0 6px;
		border-radius: 4px;
		color: #fff;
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
