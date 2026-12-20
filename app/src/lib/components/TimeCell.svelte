<script lang="ts">
	import { delayMin, hm } from '#lib/lines.ts';
	// Planzeit groß, darunter tatsächliche Zeit mit Verspätung, „pünktl.“, „Ausfall“ oder „Plan“.
	let { scheduled, actual, cancelled = false, showPlan = true }: { scheduled: string | null; actual: string | null; cancelled?: boolean; showPlan?: boolean } =
		$props();
	const d = $derived(delayMin(scheduled, actual));
</script>

<span class="time" class:cancelled>
	<span class="t">{hm(scheduled)}</span>
	{#if cancelled}
		<span class="delay bad">Ausfall</span>
	{:else if d === null}
		{#if showPlan}<span class="delay none">Plan</span>{/if}
	{:else if d > 0}
		<span class="delay late">{hm(actual)} (+{d})</span>
	{:else}
		<span class="delay ok">pünktl.</span>
	{/if}
</span>

<style>
	.time {
		width: 74px;
		flex: none;
		display: flex;
		flex-direction: column;
	}
	.t {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.cancelled .t {
		text-decoration: line-through;
		color: var(--fg2);
	}
	.delay {
		font-size: 12px;
		font-weight: 600;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.ok {
		color: var(--success);
	}
	.late {
		color: var(--caution);
	}
	.bad {
		color: var(--critical);
	}
	.none {
		color: var(--fg2);
		font-weight: 400;
	}
</style>
