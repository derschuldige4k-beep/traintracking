<script lang="ts">
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { departuresUrl } from '#lib/stops.ts';
	import { dayLabel, hm } from '#lib/lines.ts';
	let { data } = $props();
	const p = $derived(data.plan);
	const t = $derived(data.target);
	const depUrl = $derived(
		t.kind === 'abfahrten' ? `${departuresUrl({ ...t.stop, kind: 'zug' })}&um=${encodeURIComponent(t.at)}&plan=${p.id}` : null
	);
</script>

<svelte:head><title>Geplante Fahrt – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten?ansicht=geplant" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<LineBadge line={p.line} category={p.category} size="large" />
	<h1>{p.to_name}</h1>
</div>

<div class="card info">
	<span>{dayLabel(p.dep_scheduled)} · ab {hm(p.dep_scheduled)} {p.from_name} · an {hm(p.arr_scheduled)}</span>
	{#if p.reservation}<span class="res">{p.reservation}</span>{/if}
</div>

<div class="infobar {t.kind === 'fehler' ? 'error' : ''}" role="status">
	<span class="dot" aria-hidden="true">!</span>
	<span>{t.message}</span>
</div>

{#if depUrl}
	<a class="btn primary" href={depUrl}>Abfahrten ab {t.kind === 'abfahrten' ? t.stop.name : ''} um {hm(p.dep_scheduled)} öffnen</a>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.head h1 {
		font-size: 22px;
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
	.info {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 14px;
	}
	.res {
		color: var(--fg2);
	}
	.btn {
		text-decoration: none;
	}
</style>
